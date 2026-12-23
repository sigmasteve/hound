import React from 'react';
import {
  BarbellIcon,
  CaretRightIcon,
  ChartBarIcon,
  ForkKnifeIcon,
  HourglassMediumIcon,
  PencilSimpleIcon,
  PersonSimpleTaiChiIcon,
  WindIcon,
  MoonStarsIcon,
  PersonSimpleWalkIcon,
  PlayIcon,
  RankingIcon,
  StopIcon,
  TargetIcon,
} from 'phosphor-react-native';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';
import { leftText, planLabel } from '../fasting/fasting';
import type { MyFasting } from '../fasting/fastingApi';
import type { ActiveRecording } from '../record/recorder';
import { HoldMenu, type HoldItem } from './HoldMenu';
import type { RingKind } from './YourDayCard';

// Hold a Your day ring for its shortcuts (0357; Steve, Dec 2026: "I love
// ... the ability to hold on a game icon to pull up a shortcut menu. Let's
// do the same for the main circles ... start with Move circle. I should be
// able to record walk/run, count reps, log an activity. For fasting, start
// fast, end fast").
//
//   Move      Record a walk, run, hike or ride (or Open the recording while
//             one is going), Count reps, Stretch (Recover, 0468), Breathe (0469), Log an
//             activity, Open Move.
//   Fasting   End your fast (with a confirm) or Start one on your plan,
//             Another plan or start time (the Fasting screen), Open Fasting.
//   Steps     Goals and the last 7 days, Move rank, Log an activity,
//             Stats & records.

export type RingAction =
  | 'record'
  | 'recording'
  | 'reps'
  | 'stretch'
  | 'breathe'
  | 'still'
  | 'log'
  | 'move'
  | 'fast_start'
  | 'fast_end'
  | 'fasting'
  | 'goals'
  | 'rank'
  | 'stats';

const DOING: Record<string, string> = { walk: 'walk', run: 'run', hike: 'hike', ride: 'ride' };

export function RingHoldMenu({
  ring,
  fasting,
  recording,
  onAction,
  onClose,
}: {
  ring: RingKind;
  fasting: MyFasting | null;
  recording: ActiveRecording | null;
  onAction: (a: RingAction) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const ink = withAlpha(colors.text, 0.8);
  const go = (a: RingAction) => () => onAction(a);

  if (ring === 'move') {
    const items: HoldItem[] = [
      recording
        ? { label: `Open your ${DOING[recording.kind] ?? 'recording'}`, sub: 'It’s recording now', icon: <PlayIcon size={18} color={colors.green} weight="fill" />, onPress: go('recording') }
        : { label: 'Record a walk, run or ride', sub: 'GPS, with your hound on the route', icon: <PersonSimpleWalkIcon size={19} color={ink} />, onPress: go('record') },
      { label: 'Count reps', sub: 'Your hound counts and coaches', icon: <BarbellIcon size={19} color={ink} />, onPress: go('reps') },
      { label: 'Stretch', sub: 'Recover with your hound, or just stretch', icon: <PersonSimpleTaiChiIcon size={19} color={ink} />, onPress: go('stretch') },
      { label: 'Breathe', sub: 'Calm, or breath holds for cardio', icon: <WindIcon size={19} color={ink} />, onPress: go('breathe') },
      { label: 'Wind down', sub: 'Wind down or sleep with your hound', icon: <MoonStarsIcon size={19} color={ink} />, onPress: go('still') },
      { label: 'Log an activity', sub: 'A class, a ride, the gym', icon: <PencilSimpleIcon size={18} color={ink} />, onPress: go('log') },
      { label: 'Open Move', icon: <CaretRightIcon size={18} color={ink} />, onPress: go('move') },
    ];
    return <HoldMenu icon={<PersonSimpleWalkIcon size={20} color={colors.green} weight="bold" />} title="Move" sub="Shortcuts" items={items} onClose={onClose} />;
  }

  if (ring === 'fasting') {
    const o = fasting?.open ?? null;
    const hours = o ? Math.max(0, (Date.now() - new Date(o.startedAt).getTime()) / 3600000) : 0;
    const plan = fasting?.planHours ?? 16;
    const items: HoldItem[] = [
      o
        ? { label: 'End your fast now', sub: `${leftText(hours)} of ${o.goalHours} hours`, icon: <StopIcon size={18} color={colors.amber} weight="fill" />, onPress: go('fast_end') }
        : { label: `Start a ${planLabel(plan)} fast now`, sub: 'Your plan, from this minute', icon: <PlayIcon size={18} color={colors.amber} weight="fill" />, onPress: go('fast_start') },
      ...(o ? [] : [{ label: 'Another plan or start time', icon: <HourglassMediumIcon size={18} color={ink} />, onPress: go('fasting') }]),
      { label: 'Open Fasting', icon: <CaretRightIcon size={18} color={ink} />, onPress: go('fasting') },
    ];
    return (
      <HoldMenu
        icon={<ForkKnifeIcon size={20} color={colors.amber} weight="fill" />}
        title="Fasting"
        sub={o ? `Fasting · ${planLabel(o.goalHours)}` : `Your plan: ${planLabel(plan)}`}
        items={items}
        onClose={onClose}
      />
    );
  }

  const items: HoldItem[] = [
    { label: 'Goals and the last 7 days', icon: <TargetIcon size={18} color={ink} />, onPress: go('goals') },
    { label: 'Move rank', sub: 'Your place on Hound today', icon: <RankingIcon size={18} color={ink} />, onPress: go('rank') },
    { label: 'Log an activity', icon: <PencilSimpleIcon size={18} color={ink} />, onPress: go('log') },
    { label: 'Stats & records', icon: <ChartBarIcon size={18} color={ink} />, onPress: go('stats') },
  ];
  return <HoldMenu icon={<PersonSimpleWalkIcon size={20} color="#4a8fe0" weight="bold" />} title="Steps" sub="Shortcuts" items={items} onClose={onClose} />;
}
