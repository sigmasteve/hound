import { isFreshStart } from '../onboarding/freshStart';
import { takeSlot } from '../home/dailySlot';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { currentRoute } from '../usage/timeInApp';
import { getPushPermission, lastPushOfferDismissedAt } from './pushPermission';

// Asking for notifications at a good moment (0358; Steve, Dec 2026: 64 of
// 195 people had never been asked). Besides the welcome wizard's page and
// Today's card (PushAskCard), the app asks right after something a push
// would follow up on: a Fetch Trail run, joining a challenge, finishing
// Play your turns. Anywhere can call `offerPushAsk(place, copy)`; the
// PushAskHost in RootNavigator shows it if:
//   * the phone has never been asked (iOS shows its own prompt only once,
//     so ours says what they're for first);
//   * this place hasn't asked before on this phone;
//   * no ask (here or Today's card's Not now) in the last 20 hours;
//   * fewer than 4 Not nows here in all;
//   * the welcome wizard isn't showing (it has its own page).
// What happens is counted for Admin (`note_push_ask`).

export type PushAskPlace = 'today' | 'wizard' | 'fetch_trail' | 'joined' | 'turns';

export interface PushAskCopy {
  title: string;
  body: string;
}

export interface PushAskOffer extends PushAskCopy {
  place: PushAskPlace;
}

const KEY = 'pushAskMoments';
const GAP_MS = 20 * 3_600_000;
const MAX_LATERS = 4;

interface Moments {
  asked: Partial<Record<PushAskPlace, number>>;
  lastAt: number | null;
  laters: number;
}

async function read(): Promise<Moments> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { asked: s.asked ?? {}, lastAt: Number(s.lastAt) || null, laters: Number(s.laters) || 0 };
    }
  } catch {
    // Fall through to "never asked".
  }
  return { asked: {}, lastAt: null, laters: 0 };
}

async function write(m: Moments): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // Worst case a place asks once more.
  }
}

// Pure, for the tests: may this place ask now?
export function mayAsk(m: Moments, place: PushAskPlace, now: number, todayDismissedAt: number | null): boolean {
  if (m.asked[place]) return false;
  if (m.laters >= MAX_LATERS) return false;
  if (m.lastAt && now - m.lastAt < GAP_MS) return false;
  if (todayDismissedAt && now - todayDismissedAt < GAP_MS) return false;
  return true;
}

type Listener = (o: PushAskOffer) => void;
const listeners = new Set<Listener>();
let showing = false;

export function onPushAsk(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

// Never throws, never waits on the network beyond the phone's own check.
export async function offerPushAsk(place: PushAskPlace, copy: PushAskCopy, delayMs = 0): Promise<void> {
  try {
    if (showing || listeners.size === 0) return;
    if (currentRoute() === 'Setup') return;
    // A new account's first day stays quiet (freshStart.ts); the wizard asked.
    if (isFreshStart()) return;
    if ((await getPushPermission()) !== 'undetermined') return;
    const m = await read();
    if (!mayAsk(m, place, Date.now(), await lastPushOfferDismissedAt())) return;
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    if (showing || currentRoute() === 'Setup') return;
    // One interruption a day, shared with Today's pop-ups and tours
    // (home/dailySlot.ts).
    if (!takeSlot('push_ask')) return;
    showing = true;
    await write({ ...m, asked: { ...m.asked, [place]: Date.now() }, lastAt: Date.now() });
    notePushAsk(place, 'shown');
    listeners.forEach((l) => l({ place, ...copy }));
  } catch {
    // An ask is never worth an error.
  }
}

// The host's sheet closed.
export async function pushAskClosed(later: boolean): Promise<void> {
  showing = false;
  if (!later) return;
  const m = await read();
  await write({ ...m, laters: m.laters + 1 });
}

export function notePushAsk(place: PushAskPlace, what: 'shown' | 'yes' | 'granted' | 'denied' | 'later'): void {
  if (!supabase) return;
  supabase
    .rpc('note_push_ask', { p_place: place, p_what: what })
    .then(
      () => {},
      () => {},
    );
}

// The copy for each moment. Only what Hound's pushes really do: turns,
// standings, results, friends.
export const ASK_COPY = {
  // With Admin's "someone beat your score" push on (0359), it can promise it.
  fetchTrail: (score: number, beatPush = false): PushAskCopy =>
    beatPush
      ? {
          title: `Want to know if someone beats ${score.toLocaleString()}?`,
          body: 'Hound tells you once a day at most, only when you lose your place. And when it’s your turn in a game, and how you stand.',
        }
      : {
          title: `Nice run: ${score.toLocaleString()}!`,
          body: 'Want Hound to tell you when it’s your turn in a game, how you stand in your challenges, and when a friend adds you?',
        },
  joined: (name: string | null): PushAskCopy => ({
    title: name ? `You’re in ${name}` : 'You’re in',
    body: 'Want to know when it’s your turn, how you stand each day, and how it ends?',
  }),
  turns: (): PushAskCopy => ({
    title: 'All your turns are played',
    body: 'Want a nudge when the next ones are ready, and how you stand at the end of the day?',
  }),
};

// ── Admin (admin_push_ask_overview) ─────────────────────────────────

export interface PushAskPlaceRow {
  place: PushAskPlace | 'settings';
  shown: number;
  yes: number;
  granted: number;
  denied: number;
  later: number;
  shown7d: number;
}

export interface PushAskOverview {
  places: PushAskPlaceRow[];
  reach: { people: number; reachable: number; allowedNoPhone: number; notAsked: number; denied: number; unknown: number };
  week: { asked: number; granted: number };
}

export const PLACE_LABEL: Record<string, string> = {
  today: 'Today’s card',
  wizard: 'Welcome wizard',
  fetch_trail: 'After a Fetch Trail run',
  joined: 'After joining a challenge',
  turns: 'After Play your turns',
  settings: 'Settings',
};

export async function getPushAskOverview(): Promise<PushAskOverview> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('admin_push_ask_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const r = d.reach ?? {};
  return {
    places: ((d.places ?? []) as any[]).map((p) => ({
      place: p.place,
      shown: Number(p.shown) || 0,
      yes: Number(p.yes) || 0,
      granted: Number(p.granted) || 0,
      denied: Number(p.denied) || 0,
      later: Number(p.later) || 0,
      shown7d: Number(p.shown_7d) || 0,
    })),
    reach: {
      people: Number(r.people) || 0,
      reachable: Number(r.reachable) || 0,
      allowedNoPhone: Number(r.allowed_no_phone) || 0,
      notAsked: Number(r.not_asked) || 0,
      denied: Number(r.denied) || 0,
      unknown: Number(r.unknown) || 0,
    },
    week: { asked: Number(d.week?.asked) || 0, granted: Number(d.week?.granted) || 0 },
  };
}

// The fold's one line.
export function pushAskSummary(o: PushAskOverview): string {
  return `${o.reach.reachable} of ${o.reach.people} can get pushes · ${o.reach.notAsked} not asked · ${o.week.granted} of ${o.week.asked} said yes this week`;
}
