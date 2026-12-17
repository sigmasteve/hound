import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCelebratePrefs } from '../celebrate/prefs';
import type { Exercise } from './repCount';

// Your hound coaches your reps (0348; Steve, Dec 2026: "have the Hound
// offering words of encouragement, roasting, 'get down lower', 'come on
// you got this'"; mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the
// coach rows). Three coaches, picked before a set and kept on the phone:
// Hype (cheers), Drill sergeant (no excuses) and Roast me (light roasting,
// never for anyone who told Fasting they're under 16). The lines are
// picked here from what the counter saw; the screen shows them in the
// hound's speech bubble, with a sound (barks, a whine, a howl) and a buzz.

export type Coach = 'hype' | 'drill' | 'roast';

export const COACHES: { id: Coach; name: string; icon: string; pitch: string; tint: string }[] = [
  { id: 'hype', name: 'Hype', icon: '💪', pitch: '“3 more! You got this!” All cheers.', tint: '#e0893a' },
  { id: 'drill', name: 'Drill sergeant', icon: '🎖️', pitch: '“Get down lower!” No excuses.', tint: '#5b6b3a' },
  { id: 'roast', name: 'Roast me', icon: '😎', pitch: '“That one took a week.” Light roasting.', tint: '#6a4fd8' },
];
export const coachOf = (id: Coach) => COACHES.find((c) => c.id === id) ?? COACHES[0];

export interface CoachPrefs {
  coach: Coach;
  // Barks, the whine and the howl (Hound's sound setting can still turn
  // every sound off).
  sounds: boolean;
  // A tap you can feel on each rep.
  buzz: boolean;
  // Your hound says its lines out loud (1.4.0's text to speech, HAS_SPEECH;
  // Steve, Dec 2026: the spoken reps coach in the 1.4.0 build).
  voice: boolean;
}
const DEFAULTS: CoachPrefs = { coach: 'hype', sounds: true, buzz: true, voice: true };
const KEY = 'hound.reps.coach';
let cache: CoachPrefs | null = null;
const listeners = new Set<(p: CoachPrefs) => void>();

export function useCoachPrefs(): [CoachPrefs, (p: Partial<CoachPrefs>) => void] {
  const [p, setP] = useState<CoachPrefs>(cache ?? DEFAULTS);
  useEffect(() => {
    listeners.add(setP);
    if (!cache) {
      Promise.all([AsyncStorage.getItem(KEY), getCelebratePrefs().catch(() => null)])
        .then(([raw, celebrate]) => {
          const kept = raw ? (JSON.parse(raw) as Partial<CoachPrefs>) : {};
          // Before a pick, someone who chose celebrations that roast them
          // (Settings → Celebrations) starts with Roast me.
          const first: Coach = celebrate?.tone === 'roast' ? 'roast' : 'hype';
          cache = { ...DEFAULTS, ...kept, coach: COACHES.some((c) => c.id === kept.coach) ? (kept.coach as Coach) : first };
          listeners.forEach((l) => l(cache!));
        })
        .catch(() => {});
    }
    return () => {
      listeners.delete(setP);
    };
  }, []);
  const set = (next: Partial<CoachPrefs>) => {
    cache = { ...(cache ?? DEFAULTS), ...next };
    listeners.forEach((l) => l(cache!));
    AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
  };
  return [p, set];
}

// Each exercise's best set, kept on the phone, so the coach can call a new
// best as it happens (the server's bests come only when you finish).
const BEST_KEY = 'hound.reps.best';
export async function getRepBests(): Promise<Record<string, number>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(BEST_KEY)) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
export async function keepRepBest(exerciseId: string, reps: number): Promise<void> {
  const all = await getRepBests();
  if (reps <= (all[exerciseId] ?? 0)) return;
  all[exerciseId] = reps;
  await AsyncStorage.setItem(BEST_KEY, JSON.stringify(all)).catch(() => {});
}

// What happened, as the coach sees it.
export type CoachMoment =
  | { kind: 'start' }
  | { kind: 'rep'; n: number; target: number }
  | { kind: 'shallow' }
  | { kind: 'slow'; secs: number }
  | { kind: 'idle' }
  | { kind: 'lost' }
  | { kind: 'close' }
  | { kind: 'best'; n: number }
  | { kind: 'done'; n: number; target: number; shallow: number };

// The sound that goes with a line.
export type CoachSound = 'yip' | 'bark' | 'whine' | 'howl' | null;

type Bank = Record<'start' | 'rep' | 'half' | 'left3' | 'left2' | 'left1' | 'goal' | 'past' | 'shallow' | 'slow' | 'idle' | 'lost' | 'close' | 'best' | 'done' | 'doneShallow', string[]>;

// {name} the hound, {n} reps, {left} to go, {cue} the form tip, {ex} one rep
// ("push-up"). Lines stay short: they're read mid-rep, from the floor.
const LINES: Record<Coach, Bank> = {
  hype: {
    start: ['Let’s go! I’ve got the count.', '{name} is watching. Show me what you’ve got!', 'Ready when you are. Let’s go!'],
    rep: ['That’s it!', 'Looking strong!', 'Smooth!', 'Keep that rhythm!', 'Yes! Again!', 'You’re on fire!'],
    half: ['Halfway! You’re flying.', 'Halfway there. Don’t stop now!'],
    left3: ['3 more. You got this!', '3 to go. Dig in!'],
    left2: ['2 more! Come on!', '2 left. Almost there!'],
    left1: ['One more! Make it a good one!', 'Last one! Big finish!'],
    goal: ['You did it! {n}!', 'That’s the set! So proud of you.'],
    past: ['Bonus reps? Show-off!', '{n} and still going!'],
    shallow: ['Almost! {cue}', 'So close. {cue}'],
    slow: ['Breathe. Then one more.', 'Take a breath. You’ve got this.'],
    idle: ['Still with me? Let’s finish!', 'Shake it off. One more!'],
    lost: ['I can’t see you! Step back a little.', 'Where’d you go? Step back so I can see.'],
    close: ['Too close! Move the phone back a little so I see all of you.', 'I can only see part of you. Back the phone up a step.'],
    best: ['New best! I’m telling everyone!', 'That’s a new record! Wow!'],
    done: ['{name} got stronger today. Same time tomorrow?', 'Great set! {name} is so proud.'],
    doneShallow: ['Great set! Next time, every one all the way.'],
  },
  drill: {
    start: ['On the floor, recruit! Count starts now.', 'No talking. Just reps. Go!'],
    rep: ['Again!', 'Move it!', 'That’s one. I want more.', 'Did I say stop?', 'Keep it tight!'],
    half: ['Halfway. Nobody’s tired at halfway!'],
    left3: ['3 more! Get down lower!', '3 left. No quitting in my kennel!'],
    left2: ['2 more! Push!'],
    left1: ['Last one. Make it count!'],
    goal: ['Set done. Not bad, recruit.', '{n}. Acceptable. Barely.'],
    past: ['Extra credit? Now we’re talking!'],
    shallow: ['LOWER! {cue}.', 'That one doesn’t count. {cue}!', 'Get down lower! I saw that.'],
    slow: ['Is that a rep or a nap? Move!', 'Faster! The bowl’s not filling itself!'],
    idle: ['Who said break? Back down!', 'I’m still counting. Move it!'],
    lost: ['Where’d you go, recruit? Back in frame!'],
    close: ['Too close, recruit! Phone back a step. Now!'],
    best: ['New record. Don’t let it go to your head.'],
    done: ['Dismissed. Same time tomorrow, recruit.'],
    doneShallow: ['Dismissed. And next time, all the way down.'],
  },
  roast: {
    start: ['Oh, we’re exercising today? Bold.', 'I’ll count. Try to make it worth my time.'],
    rep: ['Wow. One more than zero.', 'Was that a rep or a stretch?', 'Okay, okay, I see you.', 'My tail wags faster than that.', 'Fine. That one counts.'],
    half: ['Halfway. Don’t get comfy.'],
    left3: ['3 more. I believe in you. Mostly.'],
    left2: ['2 more. Don’t make it weird.'],
    left1: ['One more. Please. My paws hurt from counting.'],
    goal: ['{n}! I take back… some of it.', 'Done? Okay, that was actually good.'],
    past: ['Show-off. Fine, keep going.'],
    shallow: ['That was a nod, not a {ex}. {cue}', 'My water bowl’s deeper than that. {cue}', 'Doing a {ex}, or bowing to me? {cue}'],
    slow: ['That one took a week.', 'My grandma’s faster, and she’s a cat.', 'Are we buffering?'],
    idle: ['Did you fall asleep down there?', 'Hello? I’m getting older here.'],
    lost: ['Where’d you go? Hiding doesn’t count.'],
    close: ['I can see up your nose. Move the phone back.', 'Too close! I need the whole you, not a close-up.'],
    best: ['New best? Who are you and what did you do with my human?'],
    done: ['Not bad. I’ll stop roasting… until tomorrow.'],
    doneShallow: ['Not bad. Some of those were bows, though.'],
  },
};

const NOUN: Record<string, string> = {
  pushups: 'push-up',
  squats: 'squat',
  situps: 'sit-up',
  jacks: 'jumping jack',
  curls: 'curl',
  press: 'press',
  lunges: 'lunge',
};

export interface CoachSay {
  text: string;
  sound: CoachSound;
  // A line that must be seen (a form tip, the last reps) over a chatty one.
  big: boolean;
}

// The line for a moment, or null for a rep the count says enough about.
// `seq` turns the bank so the same line doesn't come twice in a row.
export function coachSays(coach: Coach, m: CoachMoment, ctx: { name: string; ex: Exercise; seq: number }): CoachSay | null {
  const bank = LINES[coach];
  const pick = (list: string[], vars: Record<string, string | number> = {}) => {
    const raw = list[ctx.seq % list.length];
    const all: Record<string, string | number> = { name: ctx.name, ex: NOUN[ctx.ex.id] ?? 'rep', cue: ctx.ex.pose?.cue ?? '', ...vars };
    return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(all[k] ?? '')).replace(/\s+\./g, '.').trim();
  };
  switch (m.kind) {
    case 'start':
      return { text: pick(bank.start), sound: 'bark', big: false };
    case 'rep': {
      const left = m.target - m.n;
      if (left === 0) return { text: pick(bank.goal, { n: m.n }), sound: 'howl', big: true };
      if (left === 1) return { text: pick(bank.left1), sound: 'bark', big: true };
      if (left === 2 && m.target >= 6) return { text: pick(bank.left2), sound: 'yip', big: true };
      if (left === 3 && m.target >= 8) return { text: pick(bank.left3), sound: 'bark', big: true };
      if (m.target >= 8 && m.n === Math.ceil(m.target / 2)) return { text: pick(bank.half), sound: 'yip', big: false };
      if (left < 0) return -left % 5 === 0 ? { text: pick(bank.past, { n: m.n }), sound: 'bark', big: false } : null;
      // Now and then a word between the milestones; the yip still marks it.
      return m.n % 4 === 2 ? { text: pick(bank.rep), sound: 'yip', big: false } : null;
    }
    case 'shallow':
      return { text: pick(bank.shallow), sound: 'whine', big: true };
    case 'slow':
      return { text: pick(bank.slow, { secs: m.secs.toFixed(1) }), sound: null, big: false };
    case 'idle':
      return { text: pick(bank.idle), sound: 'yip', big: false };
    case 'lost':
      return { text: pick(bank.lost), sound: null, big: true };
    case 'close':
      return { text: pick(bank.close), sound: 'whine', big: true };
    case 'best':
      return { text: pick(bank.best, { n: m.n }), sound: 'howl', big: true };
    case 'done':
      return { text: pick(m.shallow > 1 ? bank.doneShallow : bank.done, { n: m.n }), sound: null, big: false };
  }
}

// The coach for this person: Roast me never for someone under 16.
export function allowedCoach(c: Coach, under16: boolean): Coach {
  return under16 && c === 'roast' ? 'hype' : c;
}

// A slow rep: well over the set's own pace (the middle of its first reps),
// and at least 3 seconds.
export function isSlowRep(durations: number[], last: number): boolean {
  if (durations.length < 3) return false;
  const first = [...durations.slice(0, 5)].sort((a, b) => a - b);
  const mid = first[Math.floor(first.length / 2)];
  return last >= 3000 && last > mid * 1.7;
}
