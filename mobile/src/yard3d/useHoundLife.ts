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
// - night: asleep, but a workout or steps synced at night wake it for a while
//   (Steve: "if a workout is done or sync'd, the hound wakes up, moves around
//   and goes back to sleep").
// Off when the phone asks for less motion: the hound stays at its spot.

const HELLO = 'hound.yard.hello';
const ZOOMIES = 'hound.yard.zoomies';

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

  // Night: steps or Move points that go up (a workout done, a sync) wake it.
  const seen = useRef<number | null>(null);
  const moved = o.steps + o.movePts;
  useEffect(() => {
    const was = seen.current;
    seen.current = moved;
    if (o.time === 'night' && was !== null && moved > was) setWake((n) => n + 1);
  }, [moved, o.time]);

  const h = new Date().getHours();
  let nag: LifeNag = null;
  if (o.hungry) nag = 'hungry';
  else if (h >= 12 && h < 20 && o.stepsFrac < Math.min(0.6, ((h - 7) / 14) * 0.8)) nag = 'leash';
  else if (o.water !== null && h >= 11 && o.water < (h - 8) / 12 - 0.25) nag = 'water';

  const evening = o.time === 'evening';
  const night = o.time === 'night';
  return useMemo(
    () => ({ on: !reduce, out, muddy, nag, turns: o.turns, garden: o.garden, evening, night, hello, zoomies, wake }),
    [reduce, out, muddy, nag, o.turns, o.garden, evening, night, hello, zoomies, wake],
  );
}
