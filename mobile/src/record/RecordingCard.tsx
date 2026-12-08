import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CheckIcon, PawPrintIcon, ShareNetworkIcon } from 'phosphor-react-native';
import { Pressable } from 'react-native';
import { HoundArt } from '../kennel/HoundArt';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import type { ShareContent } from '../share/ShareCard';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { RouteMap } from './RouteMap';
import { fmtPts } from '../move/move';
import type { Recording } from './recordApi';
import { fmtDist, paceText, toUnit, unitLong, unitShort } from '../units/distance';

// A walk, run, hike or ride recorded in Hound, on Move (0320; Steve, Dec
// 2026: "for workouts initiated by Hound, it should look different", and
// "we need to give folks the visibility into the things done by Hound"):
// its own card, not a row in the list, with the route on the map, the
// miles, the time and pace (speed for a ride), the steps, and whether it
// went to Health.

export const RECORDING_NAME: Record<Recording['kind'], string> = { walk: 'Walk', run: 'Run', hike: 'Hike', ride: 'Ride' };
const NAME = RECORDING_NAME;

function pace(r: Recording): string | null {
  if (r.distanceMi < 0.05 || r.minutes <= 0) return null;
  // In the person's unit (0351).
  if (r.kind === 'ride') return `${(toUnit(r.distanceMi) / (r.minutes / 60)).toFixed(1)} ${unitShort() === 'km' ? 'km/h' : 'mph'}`;
  return paceText(r.minutes, r.distanceMi);
}

function recordingStats(r: Recording): { v: string; l: string }[] {
  const p = pace(r);
  return [
    { v: `${toUnit(r.distanceMi).toFixed(2)}`, l: unitLong() },
    { v: `${r.minutes}`, l: 'min' },
    ...(p ? [{ v: p.split(' ')[0], l: p.split(' ')[1] }] : []),
    ...(r.kind === 'ride' ? [{ v: fmtPts(r.pts), l: 'Move points' }] : r.steps != null ? [{ v: fmtPts(r.steps), l: 'steps' }] : []),
  ];
}

const VERB: Record<Recording['kind'], string> = { walk: 'walked', run: 'ran', hike: 'hiked', ride: 'rode' };

// The share picture (ShareSheet's 'route'): the route with your hound at
// the finish, and the numbers.
export function recordingShare(r: Recording): ShareContent {
  return {
    kind: 'route',
    title: `${NAME[r.kind]} · ${fmtDist(r.distanceMi, { digits: 2 })}`,
    stats: recordingStats(r),
    line: `I ${VERB[r.kind]} ${fmtDist(r.distanceMi, { digits: 2, long: true })} in ${r.minutes} min with my hound on Hound 🐾`,
    points: r.points,
  };
}

// Your hound, standing at the end of the route (friendly, not a moon form).
export function RouteHound({ kennel, size }: { kennel: Kennel; size: number }) {
  return (
    <HoundArt
      rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
      mood="happy"
      neckId={kennel.neckId}
      headId={kennel.headId}
      faceId={kennel.faceId}
      coatId={kennel.coatId}
      ears={kennel.ears}
      tail={kennel.tail}
      markings={kennel.markings}
      breedId={kennel.breedId}
      bodyId={kennel.bodyId}
      feetId={kennel.feetId}
      moon={null}
      size={size}
      animate={false}
    />
  );
}

// Your hound for a map, read once: on the live map while you record, and
// at the end of a finished route.
let keptKennel: Kennel | null = null;
export function useRouteHound(size: number, enabled = true): React.ReactNode | undefined {
  const [k, setK] = useState<Kennel | null>(keptKennel);
  useEffect(() => {
    if (keptKennel || !enabled) return;
    getKennel()
      .then((x) => {
        keptKennel = x;
        setK(x);
      })
      .catch(() => {});
  }, [enabled]);
  return k ? <RouteHound kennel={k} size={size} /> : undefined;
}

// "Today", "Yesterday", or the day ("Thu, Dec 3"; with the year once it
// isn't this year's), for the list of past ones.
export function recordingDay(startedAt: string, now = new Date()): string {
  const d = new Date(startedAt);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function RecordingCard({
  r,
  kennel,
  onShare,
  withDay = false,
  embedded = false,
}: {
  r: Recording;
  kennel?: Kennel | null;
  // The share card, and the recording it's for (to count the share).
  onShare?: (c: ShareContent, r: Recording) => void;
  // On the list of past ones: the day before the time.
  withDay?: boolean;
  // Opened from its row on Move (Steve, Dec 2026: "list the activities and
  // then clicking on it, expands the details"): the row has the name and
  // time, so this is only the route, the numbers and Share, with no frame.
  embedded?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const time = new Date(r.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const at = withDay ? `${recordingDay(r.startedAt)} · ${time}` : time;
  const stats = recordingStats(r);
  return (
    <View style={embedded ? styles.embedded : styles.card} accessible accessibilityLabel={`${NAME[r.kind]} recorded in Hound at ${at}: ${stats.map((x) => `${x.v} ${x.l}`).join(', ')}`}>
      {!embedded && (
        <>
          <View style={styles.head}>
            <View style={styles.badge}>
              <PawPrintIcon size={13} color="#fff" weight="fill" />
              <Text style={styles.badgeText}>Recorded in Hound</Text>
            </View>
            <Text style={styles.when}>{at}</Text>
          </View>
          <Text style={styles.title}>{NAME[r.kind]}</Text>
        </>
      )}
      {r.points.length > 1 && (
        <RouteMap points={r.points} height={150} finish={kennel ? <RouteHound kennel={kennel} size={48} /> : undefined} finishSize={48} />
      )}
      <View style={styles.stats}>
        {stats.map((x) => (
          <View key={x.l} style={styles.stat}>
            <Text style={styles.statV}>{x.v}</Text>
            <Text style={styles.statL}>{x.l}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>
        {r.kind === 'ride' ? 'Counted in your Move points' : 'Its steps count toward your Move points'}
        {r.healthSaved ? '' : ' · not saved to Health'}
      </Text>
      <View style={styles.foot}>
        {r.healthSaved ? (
          <View style={styles.saved}>
            <CheckIcon size={12} color={colors.green} weight="bold" />
            <Text style={styles.note}>Saved to Health</Text>
          </View>
        ) : (
          <View />
        )}
        {onShare && r.points.length > 1 && (
          <Pressable
            onPress={() => onShare(recordingShare(r), r)}
            hitSlop={6}
            style={({ pressed }) => [styles.share, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={`Share your ${NAME[r.kind].toLowerCase()}`}
          >
            <ShareNetworkIcon size={16} color={colors.accentActive} weight="bold" />
            <Text style={styles.shareText}>Share</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

// The small "Hound" label for a row on Move that Hound timed or counted.
export function HoundBadge() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[styles.badge, styles.badgeSmall]}>
      <PawPrintIcon size={10} color="#fff" weight="fill" />
      <Text style={[styles.badgeText, { fontSize: 10.5 }]}>Hound</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, backgroundColor: colors.surface, padding: 12, gap: 8, borderWidth: 1.5, borderColor: withAlpha(colors.accent, 0.45) },
    embedded: { gap: 8, paddingBottom: 10 },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: colors.accent },
    badgeSmall: { paddingHorizontal: 6, paddingVertical: 2, gap: 3, borderRadius: 8 },
    badgeText: { fontSize: 12, fontFamily: font.headingSemibold, color: '#fff' },
    when: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    title: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 17, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    saved: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    share: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1.5, borderColor: withAlpha(colors.accent, 0.6) },
    shareText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.accentActive },
  });
}
