import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Pacts (0519): a time-boxed badge window like the New Year pact, counted from
// the streaks Hound already keeps (your own Hound streak, or a pair streak).
// The server decides everything; the phone only shows `pact_state`.

export type PactDay = 'kept' | 'held' | 'miss' | 'open';
export type PactStop = {
  id: string;
  days: number | null; // null: every day of the pact
  name: string;
  earned: boolean;
  how: 'solo' | 'pair' | null;
};
export type PactProgress = {
  days: PactDay[]; // one a day from the pact's first day to today
  run: number;
  best: number;
  allOk: boolean; // every day so far kept or held, from `first`
  first: string;
};
export type PactPair = PactProgress & { id: string; friendId: string; name: string };
export type PactState = {
  id: string;
  name: string;
  line: string;
  startsOn: string;
  endsOn: string;
  today: string;
  asking: boolean;
  stops: PactStop[];
  solo: PactProgress;
  pairs: PactPair[];
};

type Row = Record<string, unknown>;

const days = (v: unknown): PactDay[] => (Array.isArray(v) ? (v as PactDay[]) : []);
function progress(r: Row | undefined): PactProgress {
  const o = r ?? {};
  return {
    days: days(o.days),
    run: Number(o.run ?? 0),
    best: Number(o.best ?? 0),
    allOk: o.all_ok === true,
    first: String(o.first ?? ''),
  };
}

export async function getPact(): Promise<PactState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('pact_state');
  if (error) return null; // a server before 0519
  const d = (data ?? {}) as Row;
  const p = d.pact as Row | null;
  if (!p) return null;
  return {
    id: String(p.id),
    name: String(p.name ?? 'Pact'),
    line: String(p.line ?? ''),
    startsOn: String(p.starts_on),
    endsOn: String(p.ends_on),
    today: String(d.today ?? ''),
    asking: d.asking === true,
    stops: ((d.stops ?? []) as Row[]).map((s) => ({
      id: String(s.id),
      days: s.days == null ? null : Number(s.days),
      name: String(s.name ?? ''),
      earned: s.earned === true,
      how: s.how === 'pair' || s.how === 'solo' ? s.how : null,
    })),
    solo: progress(d.solo as Row),
    pairs: ((d.pairs ?? []) as Row[]).map((x) => ({
      ...progress(x),
      id: String(x.id),
      friendId: String(x.friend ?? ''),
      name: String(x.name ?? 'Friend'),
    })),
  };
}

export function usePact(): { pact: PactState | null; reload: () => void } {
  const [pact, setPact] = useState<PactState | null>(null);
  const reload = useCallback(() => {
    getPact().then(setPact, () => setPact(null));
  }, []);
  useEffect(reload, [reload]);
  return { pact, reload };
}

// How many days the pact runs, and how many of them are past or today.
export function pactSpan(p: PactState): { total: number; sofar: number } {
  const d = (k: string) => {
    const [y, m, dd] = k.split('-').map(Number);
    return Date.UTC(y, m - 1, dd) / 86400000;
  };
  const total = d(p.endsOn) - d(p.startsOn) + 1;
  const sofar = Math.max(0, Math.min(total, d(p.today) - d(p.startsOn) + 1));
  return { total, sofar };
}

export function shortDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Admin (0519): each pact with its stops (earned on your own / with a pair),
// the asks during it, and the push the day before.
export type PactAdmin = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  pushOn: string | null;
  enabled: boolean;
  pushEnabled: boolean;
  stops: { id: string; days: number | null; name: string; solo: number; pair: number }[];
  asked: number;
  accepted: number;
  pushed: number;
  opened: number;
};

export async function getPactAdmin(): Promise<PactAdmin[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_pact_overview');
  if (error) return null;
  return ((data ?? []) as Row[]).map((k) => ({
    id: String(k.id),
    name: String(k.name),
    startsOn: String(k.starts_on),
    endsOn: String(k.ends_on),
    pushOn: k.push_on == null ? null : String(k.push_on),
    enabled: k.enabled === true,
    pushEnabled: k.push_enabled === true,
    stops: ((k.stops ?? []) as Row[]).map((s) => ({
      id: String(s.id),
      days: s.days == null ? null : Number(s.days),
      name: String(s.name),
      solo: Number(s.solo ?? 0),
      pair: Number(s.pair ?? 0),
    })),
    asked: Number(k.asked ?? 0),
    accepted: Number(k.accepted ?? 0),
    pushed: Number(k.pushed ?? 0),
    opened: Number(k.opened ?? 0),
  }));
}

export async function setPactAdmin(id: string, p: { enabled?: boolean; push?: boolean }): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('admin_set_pact', { p_id: id, p_enabled: p.enabled ?? null, p_push: p.push ?? null });
  if (error) throw new Error(error.message);
}
