import React, { useEffect, useMemo } from 'react';
import { StepRace, type RaceRunner } from '../components/StepRace';
import { HAS_3D } from '../health/nativeBuild';
import { parseHoundAvatar } from '../kennel/houndAvatar';
import { houndLookOf } from '../fetchTrail/houndLook';
import type { Kennel } from '../kennel/kennelApi';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { Checkpoint } from '../challenges/stepStory';
import { namedIds, shortPts } from './raceTrail';
import { noteRaceChase } from './raceChaseApi';
import type { Race3DProps, Runner3D, TagTone } from './Race3D';

// A Most steps race's picture: the winding trail in 3D on a 1.3.0 build
// (Race3D, behind a lazy require), the straight 2D track before (StepRace).
// Everyone runs in 3D (the named few as full hounds with tags, the rest as
// small tokens); the 2D track keeps its top 10.

let Race3DComp: React.ComponentType<Race3DProps> | null = null;
function race3D(): React.ComponentType<Race3DProps> | null {
  if (!HAS_3D) return null;
  try {
    if (!Race3DComp) Race3DComp = require('./Race3D').Race3D as React.ComponentType<Race3DProps>;
  } catch {
    return null;
  }
  return Race3DComp;
}

export interface RaceEntry {
  id: string;
  name: string;
  avatar: string | null;
  hound: RaceRunner['hound'];
  from: number;
  to: number;
}

const ORD = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const short = shortPts;

export function lookOfAvatar(code: string | null): HoundLook {
  const a = parseHoundAvatar(code);
  return houndLookOf(a ? ({ breedId: a.breedId, coatId: a.coatId, ears: a.ears, neckId: a.neckId } as unknown as Kennel) : null);
}

export function RaceView({
  challengeId,
  entries,
  me,
  target,
  chasers = [],
  width,
  unit,
  clock,
  course,
  checkpoints,
  blackout,
  finish,
  finishLabel,
  durationMs,
  howTo,
}: {
  challengeId: string;
  // Best first, by `to`.
  entries: RaceEntry[];
  me: string;
  target?: string | null;
  chasers?: string[];
  width: number;
  unit: string;
  clock: (t: number) => string;
  // The 2D track only.
  course: number;
  checkpoints: Checkpoint[];
  blackout?: { title: string; line: string } | null;
  finish?: boolean;
  finishLabel?: string;
  durationMs?: number;
  howTo?: boolean;
}) {
  const Comp = race3D();
  useEffect(() => {
    noteRaceChase(challengeId, Comp ? 'race3d' : 'race2d');
  }, [challengeId, Comp]);

  const runners3d: Runner3D[] = useMemo(() => {
    if (!Comp) return [];
    const shown = blackout ? entries.filter((e) => e.id === me) : entries;
    const ids = shown.map((e) => e.id);
    const named = namedIds(ids, me, [target ?? '', ...chasers].filter(Boolean));
    const mine = entries.find((e) => e.id === me)?.to ?? 0;
    return shown.map((e, i) => {
      const isMe = e.id === me;
      const tone: TagTone = isMe ? 'me' : e.id === target ? 'target' : i === 0 ? 'leader' : chasers.includes(e.id) ? 'chaser' : 'plain';
      const gap = e.to - mine;
      const first = e.name.split(' ')[0];
      const tag = isMe
        ? `You · ${short(e.to)}`
        : i === 0
          ? `1 ${first} · ${short(e.to)}`
          : `${i + 1} ${first} ${gap >= 0 ? '+' : '−'}${short(Math.abs(gap))}${tone === 'chaser' ? ' · chasing' : ''}`;
      return {
        id: e.id,
        from: e.from,
        to: e.to,
        look: lookOfAvatar(e.avatar),
        me: isMe,
        target: e.id === target,
        chaser: chasers.includes(e.id),
        named: named.has(e.id),
        tag,
        short: isMe ? `${i + 1} You` : `${i + 1} ${first}`,
        tone,
      };
    });
  }, [Comp, entries, me, target, chasers, blackout]);

  if (Comp) {
    const at = entries.findIndex((e) => e.id === me);
    // Leading, who's behind and by how much (Steve's recording: the leader
    // saw an empty trail); otherwise the one just ahead.
    const nm = (e: RaceEntry) => e.name.split(' ')[0];
    const gap =
      blackout || at < 0 || entries.length < 2
        ? null
        : at === 0
          ? `▼ ${nm(entries[1])} is ${(entries[0].to - entries[1].to).toLocaleString()} behind you`
          : `▲ ${nm(entries[at - 1])} is ${(entries[at - 1].to - entries[at].to).toLocaleString()} ahead`;
    return (
      <Comp
        w={width}
        h={Math.round(width * 1.15)}
        runners={runners3d}
        clock={clock}
        place={at >= 0 && !blackout ? `${ORD(at + 1)} of ${entries.length}` : null}
        finish={finish}
        durationMs={durationMs}
        howTo={howTo}
        gap={gap}
        onCam={(c) => c !== 'me' && noteRaceChase(challengeId, c === 'leader' ? 'leader' : 'field')}
      />
    );
  }

  const runners2d: RaceRunner[] = entries.slice(0, 10).map((e) => ({ id: e.id, name: e.id === me ? 'You' : e.name.split(' ')[0], hound: e.hound, from: e.from, to: e.to, me: e.id === me }));
  return (
    <StepRace
      unit={unit}
      runners={runners2d}
      course={course}
      checkpoints={checkpoints}
      width={width}
      durationMs={durationMs}
      blackout={blackout ?? null}
      finishLabel={finishLabel}
      clock={clock}
    />
  );
}
