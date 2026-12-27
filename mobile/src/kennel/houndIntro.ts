import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { localDayKey } from '../goals/goals';

// Meeting your hound after sign-up (0483; Steve, Dec 2026, On7-On8 on the
// design canvas). The welcome wizard no longer names the hound: the first
// Today asks for its name in the hound's own spot, the hound is hungry on its
// first days until its first meal (free, in the Kennel), and that first visit
// opens "make <name> yours" (coat, ears, a photo of their own dog).
// Only for accounts the server says are new (`active`); a server without 0483
// answers nothing, and the wizard keeps Meet your hound.

export interface HoundIntro {
  active: boolean;
  name: string;
  named: boolean;
  fed: boolean;
  met: boolean;
  day: number;
  // Still in the first days, when the hungry nudge shows.
  within: boolean;
}

const today = () => localDayKey(new Date());
const NONE: HoundIntro = { active: false, name: 'Scout', named: true, fed: true, met: true, day: 99, within: false };

let cached: HoundIntro | null = null;
const listeners = new Set<(i: HoundIntro) => void>();
function publish(i: HoundIntro) {
  cached = i;
  listeners.forEach((l) => l(i));
}

export async function getHoundIntro(): Promise<HoundIntro> {
  if (!supabase) return NONE;
  const { data, error } = await supabase.rpc('my_hound_intro', { p_local_date: today() });
  if (error || !data || !(data as any).active) {
    publish(NONE);
    return NONE;
  }
  const d = data as any;
  const out: HoundIntro = {
    active: true,
    name: d.name ?? 'Scout',
    named: !!d.named,
    fed: !!d.fed,
    met: !!d.met,
    day: Number(d.day ?? 1),
    within: !!d.within,
  };
  publish(out);
  return out;
}

// Does this account meet its hound after the wizard? Asked as the wizard
// plans its pages; any failure keeps the old Meet your hound page.
export async function introAfterSignUp(): Promise<boolean> {
  try {
    return (await getHoundIntro()).active;
  } catch {
    return false;
  }
}

export async function nameHound(name: string | null): Promise<string> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('hound_intro_name', { p_local_date: today(), p_name: name });
  if (error) throw new Error(error.message);
  if (cached) publish({ ...cached, named: true, name: (data as string) ?? cached.name });
  return (data as string) ?? 'Scout';
}

export async function feedFirstMeal(): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('hound_intro_feed', { p_local_date: today() });
  if (error) throw new Error(error.message);
  if (cached) publish({ ...cached, fed: true });
}

export async function markHoundMet(how: 'done' | 'skipped'): Promise<void> {
  if (cached) publish({ ...cached, met: true });
  if (!supabase) return;
  await supabase.rpc('hound_intro_met', { p_how: how });
}

export type IntroNote = 'name_seen' | 'feed_seen' | 'feed_tap' | 'card_seen' | 'photo';
const noted = new Set<string>();
// Seen notes once a session; taps every time.
export function noteHoundIntro(what: IntroNote) {
  if (what.endsWith('_seen')) {
    if (noted.has(what)) return;
    noted.add(what);
  }
  void supabase?.rpc('note_hound_intro', { p_what: what }).then(() => undefined, () => undefined);
}

// Today and the Kennel read it on focus; a change made anywhere shows at once.
export function useHoundIntro(): { intro: HoundIntro | null; reload: () => void } {
  const [intro, setIntro] = useState<HoundIntro | null>(cached);
  const reload = useCallback(() => {
    getHoundIntro().catch(() => undefined);
  }, []);
  useEffect(() => {
    listeners.add(setIntro);
    if (!cached) reload();
    return () => {
      listeners.delete(setIntro);
    };
  }, [reload]);
  return { intro, reload };
}

// The hound shows as hungry on its first days until its first meal.
export function introHungry(i: HoundIntro | null): boolean {
  return !!i && i.active && i.within && !i.fed;
}

// The first Today asks for its name.
export function introNeedsName(i: HoundIntro | null): boolean {
  return !!i && i.active && !i.named;
}
