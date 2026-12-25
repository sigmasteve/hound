import { supabase } from "../lib/supabase";

// The hound game's neighbors and their errands, for Admin (0501). The game
// asks hg_errands for the open ones and plays them; this is the list.

export type ErrandKind = "clue" | "go" | "play" | "bring";
export type ErrandStatus = "off" | "draft" | "on";
export type ErrandWho = "test" | "everyone";
export type Material = "stick" | "stone" | "shell";

export interface ErrandGives {
  stick: number;
  stone: number;
  shell: number;
  scent: number;
}

export interface Errand {
  id: string;
  neighbor: string;
  kind: ErrandKind;
  target: string | null;
  count: number | null;
  title: string;
  ask: string;
  remind: string;
  thanks: string;
  after: string | null;
  weekly: boolean;
  gives: ErrandGives;
  status: ErrandStatus;
  firstDay: string | null;
  lastDay: string | null;
  who: ErrandWho;
  sort: number;
  // Counts, test accounts left out.
  asked: number;
  done: number;
  people: number;
  asked7d: number;
  done7d: number;
}

export interface Neighbor {
  id: string;
  name: string;
  enabled: boolean;
  sort: number;
}

export interface HoundGameErrands {
  errandPts: number;
  neighbors: Neighbor[];
  errands: Errand[];
  puzzles: string[];
  people7d: number;
  done7d: number;
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

function errandOf(e: Record<string, any>): Errand {
  return {
    id: e.id,
    neighbor: e.neighbor,
    kind: e.kind,
    target: e.target ?? null,
    count: e.count ?? null,
    title: e.title ?? "",
    ask: e.ask ?? "",
    remind: e.remind ?? "",
    thanks: e.thanks ?? "",
    after: e.after ?? null,
    weekly: !!e.weekly,
    gives: {
      stick: num(e.gives?.stick),
      stone: num(e.gives?.stone),
      shell: num(e.gives?.shell),
      scent: num(e.gives?.scent),
    },
    status: e.status ?? "draft",
    firstDay: e.first_day ?? null,
    lastDay: e.last_day ?? null,
    who: e.who ?? "everyone",
    sort: num(e.sort),
    asked: num(e.asked),
    done: num(e.done),
    people: num(e.people),
    asked7d: num(e.asked_7d),
    done7d: num(e.done_7d),
  };
}

// null: the server doesn't have 0501 yet.
export async function getHoundGameErrands(): Promise<HoundGameErrands | null> {
  if (!supabase) throw new Error("No connection to Hound.");
  const { data: d, error } = await supabase.rpc("admin_hg_errands_overview");
  if (error || !d) return null;
  return {
    errandPts: num(d.errand_pts),
    neighbors: Array.isArray(d.neighbors) ? d.neighbors : [],
    errands: Array.isArray(d.errands) ? d.errands.map(errandOf) : [],
    puzzles: Array.isArray(d.puzzles) ? d.puzzles : [],
    people7d: num(d.people_7d),
    done7d: num(d.done_7d),
  };
}

export async function setHoundGameNeighbor(
  id: string,
  enabled: boolean,
  name?: string,
): Promise<void> {
  if (!supabase) throw new Error("No connection to Hound.");
  const { error } = await supabase.rpc("admin_hg_set_neighbor", {
    p_id: id,
    p_name: name ?? null,
    p_enabled: enabled,
  });
  if (error) throw new Error(error.message);
}

export type ErrandDraft = Omit<
  Errand,
  "asked" | "done" | "people" | "asked7d" | "done7d"
>;

export async function saveHoundGameErrand(e: ErrandDraft): Promise<void> {
  if (!supabase) throw new Error("No connection to Hound.");
  const { error } = await supabase.rpc("admin_hg_save_errand", {
    p_errand: {
      id: e.id,
      neighbor: e.neighbor,
      kind: e.kind,
      target: e.kind === "clue" ? null : e.target,
      count: e.kind === "bring" ? e.count : null,
      title: e.title,
      ask: e.ask,
      remind: e.remind,
      thanks: e.thanks,
      after: e.after || null,
      weekly: e.weekly,
      gives: e.gives,
      status: e.status,
      first_day: e.firstDay || null,
      last_day: e.lastDay || null,
      who: e.who,
      sort: e.sort,
    },
  });
  if (error) throw new Error(error.message);
}

export async function setHoundGameErrandStatus(
  id: string,
  status: ErrandStatus,
): Promise<void> {
  if (!supabase) throw new Error("No connection to Hound.");
  const { error } = await supabase.rpc("admin_hg_set_errand_status", {
    p_id: id,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}
