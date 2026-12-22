import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localDayKey } from '../goals/goals';
import { getCare } from '../care/care';
import { onAppSynced } from '../challenges/appSync';
import { useActiveRecording } from '../record/useActiveRecording';
import type { LifeFacts, LifeNag } from './houndLife';
import type { YardTime } from './yardWorld';

// What the yard's hound does today (houndLife.ts; Steve, Dec 2026: "make the
// yard feel alive ... no Hound/Dog ever sits/stands in one place", option A:
// moments from your own day). Worked out on the phone from what Today has:
// - hello: the day's first look at the yard (kept on the phone);
// - out: a walk, run or ride is recording (away with you, back with a stick);
// - muddy: the Kennel's bath rule (0169: home muddy from a long walk, not
//   bathed yet), so the tub comes out;
// - zoomies: the step goal hit, once a day;
// - nags, body language only (Steve: "I like the nagging staying body language
//   only"): hungry begs, an afternoon short of steps sits with its leash, water
//   behind the day noses the bowl;
// - night (8 PM to 6 AM): asleep inside the doghouse, its head out of the
//   door (Steve, Dec 2026: "it should be in it's doghouse sleeping for the
//   majority of the time"). A workout that reaches Hound at night (Move points
//   going up, or a walk's worth of steps, 1,000 or more since the last look)
//   brings it out to move round the yard for 30 minutes, then back to bed
//   (Steve: "If I do a workout at 10pm, I would want my hound to come out and
//   move around some, within x amount of time of the workout"). What was last
//   seen and when it's up till are kept on the phone, so a workout synced
//   while Hound was closed counts when it opens.
// Off when the phone asks for less motion: the hound stays at its spot.

const HELLO = 'hound.yard.hello';
const ZOOMIES = 'hound.yard.zoomies';
const SEEN = 'hound.yard.seen';
const AWAKE = 'hound.yard.awakeUntil';
// Up this long after a workout at night.
export const AWAKE_MS = 30 * 60 * 1000;
// A walk's worth of steps since the last look wakes it too (a walk's Move
// points are its steps); a few steps round the house don't.
const WAKE_STEPS = 1000;

export function useHoundLife(o: {
  time: YardTime;
  steps: number;
  stepsFrac: number;
  movePts: number;
  water: number | null;
  hungry: boolean;
  turns: boolean;
  garden: boolean;
}): LifeFacts {
  const [reduce, setReduce] = useState(false);
  const [hello, setHello] = useState(0);
  const [zoomies, setZoomies] = useState(0);
  const [wake, setWake] = useState(0);
  const [awakeUntil, setAwakeUntil] = useState(0);
  const [muddy, setMuddy] = useState(false);
  const rec = useActiveRecording();
  const out = !!rec;
  const day = localDayKey(new Date());

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);

  // The day's first look: hello (not at night, it's asleep).
  useEffect(() => {
    if (o.time === 'night') return;
    AsyncStorage.getItem(HELLO)
      .then((d) => {
        if (d === day) return;
        AsyncStorage.setItem(HELLO, day).catch(() => {});
        // A beat after the yard is up, so the moment is seen.
        setTimeout(() => setHello((n) => n + 1), 1200);
      })
      .catch(() => {});
  }, [day, o.time === 'night']);

  // The step goal hit: zoomies once a day.
  useEffect(() => {
    if (o.stepsFrac < 1 || o.time === 'night') return;
    AsyncStorage.getItem(ZOOMIES)
      .then((d) => {
        if (d === day) return;
        AsyncStorage.setItem(ZOOMIES, day).catch(() => {});
        setTimeout(() => setZoomies((n) => n + 1), 1600);
      })
      .catch(() => {});
  }, [o.stepsFrac >= 1, day, o.time === 'night']);

  // Muddy from a long walk, not yet bathed: read again after each sync and walk.
  useEffect(() => {
    const load = () =>
      getCare(localDayKey(new Date()))
        .then((c) => setMuddy(!!c?.bath?.muddy && !c.bath.bathed))
        .catch(() => {});
    load();
    return onAppSynced(load);
  }, [out]);

  // Still up from a workout before Hound was last closed.
  useEffect(() => {
    AsyncStorage.getItem(AWAKE)
      .then((v) => {
        const t = Number(v);
        if (t > Date.now()) setAwakeUntil(t);
      })
      .catch(() => {});
  }, []);

  // Night: a workout (Move points up) or a walk's steps since the last look
  // bring it out for AWAKE_MS. The day's numbers last seen are kept on the
  // phone, day and night, only ever going up (a screen still loading reads 0).
  const seen = useRef<{ day: string; steps: number; move: number } | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const check = (was: { day: string; steps: number; move: number } | null) => {
      if (!live) return;
      const now = { day, steps: Math.max(o.steps, was?.day === day ? was.steps : 0), move: Math.max(o.movePts, was?.day === day ? was.move : 0) };
      const came = was?.day === day && (o.movePts > was.move || o.steps >= was.steps + WAKE_STEPS);
      seen.current = now;
      if (!was || now.steps !== was.steps || now.move !== was.move || now.day !== was.day) AsyncStorage.setItem(SEEN, JSON.stringify(now)).catch(() => {});
      if (came && o.time === 'night') {
        const until = Date.now() + AWAKE_MS;
        setAwakeUntil(until);
        setWake((n) => n + 1);
        AsyncStorage.setItem(AWAKE, String(until)).catch(() => {});
      }
    };
    if (seen.current !== undefined) check(seen.current);
    else
      AsyncStorage.getItem(SEEN)
        .then((v) => check(v ? JSON.parse(v) : null))
        .catch(() => check(null));
    return () => {
      live = false;
    };
  }, [o.steps, o.movePts, o.time, day]);


  const h = new Date().getHours();
  let nag: LifeNag = null;
  if (o.hungry) nag = 'hungry';
  else if (h >= 12 && h < 20 && o.stepsFrac < Math.min(0.6, ((h - 7) / 14) * 0.8)) nag = 'leash';
  else if (o.water !== null && h >= 11 && o.water < (h - 8) / 12 - 0.25) nag = 'water';

  const evening = o.time === 'evening';
  const night = o.time === 'night';
  return useMemo(
    () => ({ on: !reduce, out, muddy, nag, turns: o.turns, garden: o.garden, evening, night, hello, zoomies, wake, awakeUntil }),
    [reduce, out, muddy, nag, o.turns, o.garden, evening, night, hello, zoomies, wake, awakeUntil],
  );
}
