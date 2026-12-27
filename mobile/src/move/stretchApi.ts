import { supabase } from '../lib/supabase';

// Recover (stretching, 0468): counts for Admin and its overview. The
// sessions themselves are Move's routines (move_session_start / _finish,
// refs starting 'stretch').

// Where a stretch was offered or opened: Move's Recover pick, after a
// recorded walk, run, hike or ride, or the Move ring's hold menu.
export type StretchNote = 'sheet' | 'pick_seen' | 'pick_tap' | 'record_seen' | 'record_tap' | 'ring_tap' | 'open_areas';

export function noteStretch(what: StretchNote, ref?: string | null): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_stretch', { p_what: what, p_ref: ref ?? null })).catch(() => {});
}

export interface StretchOverview {
  config: { openMaxMin: number };
  tried: number;
  people7d: number;
  people30d: number;
  sessions7d: number;
  minutes7d: number;
  stopped7d: number;
  open: {
    sessions30d: number;
    people30d: number;
    avgMin: number | null;
    capped30d: number;
  };
  byRef: {
    ref: string;
    sessions30d: number;
    people30d: number;
    avgMin: number | null;
  }[];
  places: { what: string; ref: string | null; n7d: number; people7d: number }[];
}

export async function getStretchOverview(): Promise<StretchOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_stretch_overview');
  if (error || !data) return null;
  const d = data as any;
  const n = (v: unknown) => Number(v ?? 0);
  const nn = (v: unknown) => (v == null ? null : Number(v));
  return {
    config: { openMaxMin: n(d.config?.open_max_min) },
    tried: n(d.tried),
    people7d: n(d.people_7d),
    people30d: n(d.people_30d),
    sessions7d: n(d.sessions_7d),
    minutes7d: n(d.minutes_7d),
    stopped7d: n(d.stopped_7d),
    open: {
      sessions30d: n(d.open?.sessions_30d),
      people30d: n(d.open?.people_30d),
      avgMin: nn(d.open?.avg_min),
      capped30d: n(d.open?.capped_30d),
    },
    byRef: ((d.by_ref ?? []) as any[]).map((r) => ({
      ref: String(r.ref),
      sessions30d: n(r.sessions_30d),
      people30d: n(r.people_30d),
      avgMin: nn(r.avg_min),
    })),
    places: ((d.places ?? []) as any[]).map((r) => ({
      what: String(r.what),
      ref: r.ref ?? null,
      n7d: n(r.n_7d),
      people7d: n(r.people_7d),
    })),
  };
}

export async function setStretchConfig(openMaxMin: number): Promise<void> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { error } = await supabase.rpc('admin_set_stretch_config', {
    p_open_max_min: openMaxMin,
  });
  if (error) throw new Error(error.message);
}
