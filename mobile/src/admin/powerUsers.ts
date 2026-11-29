import { supabase } from '../lib/supabase';

// Power users (0288): people who've been in a lot of Global challenges,
// added to a new one by an admin (Admin → Publish → a Global challenge →
// Add power users).

async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => Number(v ?? 0);

export interface PowerFilter {
  minGlobals: number;
  // null: no most.
  maxGlobals: number | null;
  // null: any time.
  activeDays: number | null;
  push: boolean;
}

export const DEFAULT_POWER_FILTER: PowerFilter = { minGlobals: 5, maxGlobals: null, activeDays: 30, push: true };

export async function getPowerFilter(): Promise<PowerFilter> {
  const d = await rpc<any>('admin_global_power_config');
  return {
    minGlobals: num(d?.min_globals) || 5,
    maxGlobals: d?.max_globals == null ? null : num(d.max_globals),
    activeDays: d?.active_days == null ? null : num(d.active_days),
    push: d?.push !== false,
  };
}

export interface PowerPerson {
  id: string;
  name: string;
  username: string | null;
  globals: number;
  lastActiveAt: string | null;
}

export async function previewPowerUsers(challengeId: string, f: PowerFilter): Promise<{ count: number; people: PowerPerson[] }> {
  const d = await rpc<any>('admin_global_power_preview', {
    p_challenge: challengeId,
    p_min: f.minGlobals,
    p_max: f.maxGlobals,
    p_active_days: f.activeDays,
  });
  return {
    count: num(d?.count),
    people: (d?.people ?? []).map((p: any) => ({
      id: String(p.id),
      name: String(p.name ?? 'Someone'),
      username: p.username ?? null,
      globals: num(p.globals),
      lastActiveAt: p.last_active_at ?? null,
    })),
  };
}

export async function addPowerUsers(challengeId: string, f: PowerFilter): Promise<{ added: number; skipped: number }> {
  const d = await rpc<any>('admin_global_power_add', {
    p_challenge: challengeId,
    p_min: f.minGlobals,
    p_max: f.maxGlobals,
    p_active_days: f.activeDays,
    p_push: f.push,
  });
  return { added: num(d?.added), skipped: num(d?.skipped) };
}

export interface PowerOverview {
  config: { minGlobals: number; maxGlobals: number | null; activeDays: number | null };
  added: number;
  people: number;
  challenges: number;
  added30d: number;
  stillIn: number;
  left: number;
  byChallenge: { name: string; added: number; stillIn: number; at: string }[];
}

export async function getPowerOverview(): Promise<PowerOverview> {
  const d = await rpc<any>('admin_global_power_overview');
  return {
    config: {
      minGlobals: num(d?.config?.min_globals) || 5,
      maxGlobals: d?.config?.max_globals == null ? null : num(d.config.max_globals),
      activeDays: d?.config?.active_days == null ? null : num(d.config.active_days),
    },
    added: num(d?.added),
    people: num(d?.people),
    challenges: num(d?.challenges),
    added30d: num(d?.added_30d),
    stillIn: num(d?.still_in),
    left: num(d?.left),
    byChallenge: (d?.by_challenge ?? []).map((x: any) => ({ name: String(x.name), added: num(x.added), stillIn: num(x.still_in), at: String(x.at) })),
  };
}

// "In 5+ Globals, active in 30 days" / "In 5 to 10 Globals, any time".
export function filterLine(f: { minGlobals: number; maxGlobals: number | null; activeDays: number | null }): string {
  const range = f.maxGlobals == null ? `${f.minGlobals}+` : f.maxGlobals === f.minGlobals ? `${f.minGlobals}` : `${f.minGlobals} to ${f.maxGlobals}`;
  return `In ${range} Global ${f.maxGlobals === 1 && f.minGlobals === 1 ? 'challenge' : 'challenges'}, ${f.activeDays == null ? 'active any time' : `active in the last ${f.activeDays} days`}`;
}

export function powerSummary(o: PowerOverview): string {
  return o.added === 0 ? 'None added yet' : `${o.added} added to ${o.challenges} ${o.challenges === 1 ? 'challenge' : 'challenges'} · ${o.stillIn} still in`;
}
