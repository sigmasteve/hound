import { Linking, Platform } from 'react-native';
import type { HealthProvider, LiveReads } from './types';
import { getMyStepFreshness, type MyStepFreshness } from './stepFreshness';
import { flushHealthSync, noteHealthSync } from './syncLog';
import { fmtDist } from '../units/distance';

// The live check (Steve, Dec 2026: "validate in real-time connectivity to
// pull data", on the welcome page's Connect Health and every time Health
// data opens; HC1-HC6 on the design canvas). A few small reads from Apple
// Health or Health Connect (`liveReads` on the provider) and the number
// Hound's server has for today (0475), turned into lines that say what came
// back: green fine, amber worth knowing, red nothing will count until it's
// fixed, grey nothing to say. It only reads; syncing stays appSync's.
//
// Apple never tells an app that reading was turned off, so an iPhone's red
// says what was found ("no steps in 7 days, but workouts read") and the
// likely fix, never "you denied access".

export type Tone = 'ok' | 'warn' | 'bad' | 'off';
export type Fix = 'allow' | 'open_health' | 'open_hc' | 'get_hc' | 'ask_workouts' | 'background' | 'log' | 'walk_watch' | 'walk_phone';
export type Place = 'welcome' | 'health_data';

export interface CheckRow {
  key: 'access' | 'steps' | 'workouts' | 'heart' | 'background' | 'server';
  tone: Tone;
  // What went wrong, for Admin's counts ('steps_none'); null when fine.
  code: string | null;
  title: string;
  detail: string;
  src?: string;
  fixes?: Fix[];
}

export interface CheckResult {
  at: Date;
  tone: Tone;
  rows: CheckRow[];
  // The phone has steps that haven't reached Hound yet.
  behind: boolean;
}

export const IPAD = Platform.OS === 'ios' && (Platform as { isPad?: boolean }).isPad === true;

// A time in words: "10:42 AM", "yesterday 6:05 PM", "Dec 19".
export function whenText(d: Date, now = new Date()): string {
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return t;
  if (days === 1) return `yesterday ${t}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const n = (x: number) => x.toLocaleString('en-US');
const worst = (rows: CheckRow[]): Tone =>
  rows.some((r) => r.tone === 'bad') ? 'bad' : rows.some((r) => r.tone === 'warn') ? 'warn' : 'ok';

function workoutRow(r: LiveReads): CheckRow {
  const w = r.lastWorkout;
  if (r.allowed && !r.allowed.exercise) {
    return { key: 'workouts', tone: 'warn', code: 'workouts_off', title: 'Workouts: not allowed', detail: 'Rides, lifts and classes won’t reach Move until Health Connect shares workouts.', fixes: ['allow'] };
  }
  if (!w) {
    return {
      key: 'workouts',
      tone: 'off',
      code: null,
      title: 'Workouts: none in 7 days',
      detail: IPAD
        ? 'Add one in the Health app or log one in Hound, and it shows up here.'
        : 'If you work out with a watch or an app, check it shares workouts with ' + (Platform.OS === 'android' ? 'Health Connect.' : 'Apple Health.'),
    };
  }
  if (r.onlyHounds) {
    return {
      key: 'workouts',
      tone: 'warn',
      code: 'workouts_hound_only',
      title: 'Workouts: only Hound’s own',
      detail: 'Apple Health is sharing only the workouts Hound saved. Ask again to share the rest (a watch, Peloton, Strava).',
      fixes: ['ask_workouts'],
    };
  }
  const what = [w.name, w.mi ? fmtDist(w.mi) : w.min ? `${w.min} min` : null].filter(Boolean).join(', ');
  const from = w.app ? (IPAD && w.app === 'Health' ? ', added in the Health app' : `, from ${w.app}`) : '';
  return { key: 'workouts', tone: 'ok', code: null, title: `Last workout: ${what}`, detail: `${whenText(w.at)}${from}` };
}

function heartRow(r: LiveReads): CheckRow | null {
  if (r.heart === undefined || IPAD) return null;
  if (!r.heart) return { key: 'heart', tone: 'off', code: null, title: 'Heart rate: none today', detail: 'Only a watch or band records it. Without one, nothing’s missing.' };
  return { key: 'heart', tone: 'ok', code: null, title: `Heart rate: ${r.heart.bpm} bpm`, detail: `At ${whenText(r.heart.at)}` };
}

function iosRows(r: LiveReads): CheckRow[] {
  if (r.notAsked) {
    return [
      {
        key: 'access',
        tone: 'bad',
        code: 'not_asked',
        title: `Apple Health hasn’t been asked on this ${IPAD ? 'iPad' : 'phone'}`,
        detail: `Usually after a new ${IPAD ? 'iPad' : 'iPhone'} or reinstalling Hound. Hound remembered, Apple Health didn’t.`,
        fixes: ['allow'],
      },
      { key: 'steps', tone: 'off', code: null, title: 'Steps, workouts, heart rate', detail: 'Not read until you allow it' },
    ];
  }
  const rows: CheckRow[] = [];
  const s = r.lastStep;
  if (r.stepsError) {
    rows.push({
      key: 'steps',
      tone: 'bad',
      code: `steps_${r.stepsError}`,
      title: 'Apple Health didn’t answer',
      detail: r.stepsError === 'locked' ? 'Unlock your phone, then check again.' : 'Close Hound fully, open it again, then check again.',
    });
  } else if (IPAD) {
    if (r.stepsToday && s) {
      rows.push({ key: 'steps', tone: 'ok', code: null, title: `Steps today: ${n(r.stepsToday)}`, detail: `The last at ${whenText(s.at)}${s.app ? `, added in ${s.app === 'Health' ? 'the Health app' : s.app}` : ''}` });
    } else {
      rows.push({
        key: 'steps',
        tone: 'warn',
        code: s ? 'ipad_none_today' : 'ipad_none_7d',
        title: 'Nothing in Apple Health on this iPad today',
        detail: 'An iPad doesn’t count steps by itself. Add today’s steps or a workout in the Health app, or log one in Hound.',
        fixes: ['open_health', 'log'],
      });
    }
  } else if (!s) {
    rows.push({
      key: 'steps',
      tone: 'bad',
      code: r.workouts7 > 0 ? 'steps_off' : 'steps_none',
      title: 'Steps: none in 7 days',
      detail:
        r.workouts7 > 0
          ? 'Workouts came through, so Hound can read Apple Health: Steps is off for Hound.'
          : 'Usually Steps is off for Hound in Apple Health.',
      src: 'Health app → your picture → Apps → Hound → turn on Steps. Already on? Settings → Privacy & Security → Motion & Fitness → Fitness Tracking.',
      fixes: ['open_health'],
    });
  } else if (r.stepsToday) {
    rows.push({ key: 'steps', tone: 'ok', code: null, title: `Steps today: ${n(r.stepsToday)}`, detail: `The last at ${whenText(s.at)}${s.app ? `, from ${s.app}` : ''}` });
  } else {
    rows.push({
      key: 'steps',
      tone: 'warn',
      code: 'steps_none_today',
      title: 'Steps: 0 today',
      detail: `The last came ${whenText(s.at)}${s.app ? ` from ${s.app}` : ''}. Carry the phone or wear the watch; Health is sharing fine.`,
    });
  }
  rows.push(workoutRow(r));
  const h = heartRow(r);
  if (h) rows.push(h);
  return rows;
}

function androidRows(r: LiveReads): CheckRow[] {
  if (r.hcMissing) {
    return [
      {
        key: 'access',
        tone: 'bad',
        code: r.hcMissing === 'update' ? 'hc_update' : 'hc_missing',
        title: r.hcMissing === 'update' ? 'Health Connect needs an update' : 'Health Connect isn’t on this phone',
        detail: r.hcMissing === 'update' ? 'Update it from Google Play, then check again.' : 'Get it from Google Play (Android 14 and newer have it built in), then check again.',
        fixes: ['get_hc'],
      },
    ];
  }
  const a = r.allowed ?? { steps: false, distance: false, exercise: false, heart: false };
  const names: [boolean, string][] = [
    [a.steps, 'Steps'],
    [a.distance, 'Distance'],
    [a.exercise, 'Workouts'],
    [a.heart, 'Heart rate'],
  ];
  const on = names.filter(([v]) => v).map(([, k]) => k);
  const off = names.filter(([v]) => !v).map(([, k]) => k);
  const rows: CheckRow[] = [];
  if (!a.steps) {
    rows.push({ key: 'access', tone: 'bad', code: 'hc_no_steps', title: 'Health Connect isn’t sharing steps with Hound', detail: off.length < 4 ? `Allowed: ${on.join(', ')}. Steps is off.` : 'Nothing is allowed yet.', fixes: ['allow', 'open_hc'] });
    return rows;
  }
  rows.push(
    off.length
      ? { key: 'access', tone: 'warn', code: 'hc_partial', title: `Allowed: ${on.join(', ')}`, detail: `Off: ${off.join(', ')}.`, fixes: ['allow'] }
      : { key: 'access', tone: 'ok', code: null, title: 'Health Connect: all allowed', detail: on.join(', ') },
  );
  const s = r.lastStep;
  if (r.stepsError) {
    rows.push({
      key: 'steps',
      tone: 'bad',
      code: `steps_${r.stepsError}`,
      title: 'Health Connect didn’t answer',
      detail: r.stepsError === 'rate_limited' ? 'It’s busy for a few minutes. Check again shortly.' : 'Close Hound fully, open it again, then check again.',
    });
  } else if (!s) {
    rows.push({
      key: 'steps',
      tone: 'bad',
      code: 'hc_no_writer',
      title: 'No app is sending steps',
      detail: 'Nothing wrote steps to Health Connect in 7 days. Samsung Health, Google Fit or your watch’s app has to share them.',
      src: 'In that app: Settings → Health Connect → allow Steps',
      fixes: ['open_hc'],
    });
  } else if (r.stepsToday) {
    rows.push({ key: 'steps', tone: 'ok', code: null, title: `Steps today: ${n(r.stepsToday)}`, detail: `The last at ${whenText(s.at)}${s.app ? `, from ${s.app}` : ''}` });
  } else {
    rows.push({ key: 'steps', tone: 'warn', code: 'steps_none_today', title: 'Steps: 0 today', detail: `The last came ${whenText(s.at)}${s.app ? ` from ${s.app}` : ''}. Nothing counted yet today.` });
  }
  if (a.exercise) rows.push(workoutRow(r));
  const h = a.heart ? heartRow(r) : null;
  if (h) rows.push(h);
  if (r.background === 'missing') {
    rows.push({ key: 'background', tone: 'warn', code: 'hc_no_background', title: 'Reading with Hound closed: off', detail: 'Steps reach your challenges only while Hound is open.', fixes: ['background'] });
  } else if (r.background === 'no_build') {
    rows.push({ key: 'background', tone: 'off', code: null, title: 'Reading with Hound closed', detail: 'Comes with the next app update from Google Play. Until then, open Hound to sync.' });
  }
  return rows;
}

function serverRow(r: LiveReads, f: MyStepFreshness | null): CheckRow | null {
  if (!f || r.hcMissing || (r.notAsked && !f.lastAt)) return null;
  const phone = r.stepsToday;
  if (phone != null && phone > f.steps) {
    return {
      key: 'server',
      tone: 'warn',
      code: 'server_behind',
      title: f.stepsAt ? `Reached Hound ${whenText(f.stepsAt)}` : 'Not on Hound yet today',
      detail: `This ${IPAD ? 'iPad' : 'phone'} has ${n(phone - f.steps)} more than Hound. Sending them now…`,
    };
  }
  if (f.steps > 0) {
    return { key: 'server', tone: 'ok', code: null, title: 'Reached Hound', detail: `Hound has ${n(f.steps)} for today${f.stepsAt ? `, sent ${whenText(f.stepsAt)}` : ''}`, src: 'Your challenges and the Move board use this number' };
  }
  if (f.lastAt) {
    return { key: 'server', tone: phone === 0 ? 'off' : 'warn', code: phone === 0 ? null : 'server_none_today', title: 'Reached Hound', detail: `Nothing today yet. The last steps came ${whenText(f.lastAt)}` };
  }
  return { key: 'server', tone: 'off', code: null, title: 'Reached Hound', detail: 'No steps have reached Hound yet.' };
}

let last: { result: CheckResult; place: Place } | null = null;
let running: Promise<CheckResult | null> | null = null;

// At most once a minute unless `force` (Check again), so opening Health
// data again and again stays clear of Health Connect's limits.
// NW6 (Steve, Dec 2026: a player in a walks-only miles challenge opened
// Health data three times, saw green, and no walk had ever reached Hound):
// in a challenge that counts walks only, "none in 7 days" isn't grey, it's
// the reason nothing counts, so it turns amber, names the challenge and
// offers the challenge card's two answers.
export function walksRow(rows: CheckRow[], reads: Pick<LiveReads, 'lastWorkout'>, walksOnly: string | null | undefined): CheckRow[] {
  if (!walksOnly || reads.lastWorkout) return rows;
  return rows.map((r) =>
    r.key === 'workouts' && r.tone === 'off'
      ? {
          key: 'workouts',
          tone: 'warn',
          code: 'walks_missing',
          title: 'Walks: none reaching Hound',
          detail: `${walksOnly} counts walks only. Yours aren’t counting.`,
          fixes: ['walk_watch', 'walk_phone'],
        }
      : r,
  );
}

export function runLiveCheck(health: HealthProvider, place: Place, opts: { force?: boolean; walksOnly?: string | null } = {}): Promise<CheckResult | null> {
  if (!health.liveReads) return Promise.resolve(null);
  if (!opts.force && last && Date.now() - last.result.at.getTime() < 60_000) return Promise.resolve(last.result);
  if (running) return running;
  running = (async () => {
    try {
      const [reads, fresh] = await Promise.all([
        health.liveReads!(),
        place === 'welcome' ? Promise.resolve(null) : getMyStepFreshness().catch(() => null),
      ]);
      const rows = walksRow(health.platform === 'android' ? androidRows(reads) : iosRows(reads), reads, place === 'health_data' ? opts.walksOnly : null);
      const server = place === 'welcome' ? null : serverRow(reads, fresh);
      if (server) rows.push(server);
      const result: CheckResult = { at: new Date(), tone: worst(rows), rows, behind: server?.code === 'server_behind' };
      last = { result, place };
      noteHealthSync('live_check', `${place}:${result.tone}`);
      for (const r of rows) if (r.code) noteHealthSync('live_check', `row:${r.code}`.slice(0, 40));
      void flushHealthSync();
      return result;
    } catch {
      return null;
    } finally {
      running = null;
    }
  })();
  return running;
}

export function noteLiveFix(fix: Fix): void {
  noteHealthSync('live_fix', fix);
}

// Do a fix (not 'log', which is the screen's). True when the check should
// run again straight after (an answer came back), false when it opened
// another app (Health data runs it again on coming back).
export async function applyFix(health: HealthProvider, fix: Fix): Promise<boolean> {
  noteLiveFix(fix);
  switch (fix) {
    case 'allow':
      await health.requestAuthorization().catch(() => {});
      return true;
    case 'ask_workouts':
      await health.requestWorkoutAccess?.().catch(() => false);
      return true;
    case 'background':
      await health.requestBackgroundAccess?.().catch(() => false);
      return true;
    case 'open_health':
      await Linking.openURL('x-apple-health://').catch(() => {});
      return false;
    case 'open_hc':
      health.openSettings?.();
      return false;
    case 'get_hc':
      await Linking.openURL('market://details?id=com.google.android.apps.healthdata').catch(() =>
        Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata').catch(() => {}),
      );
      return false;
    default:
      return false;
  }
}
