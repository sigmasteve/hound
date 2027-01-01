import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CaretLeftIcon, CheckIcon, HourglassMediumIcon, LightningIcon, ShareNetworkIcon, SnowflakeIcon, TrophyIcon, WindIcon, XIcon } from 'phosphor-react-native';
import { ShareSheet } from '../share/ShareSheet';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { PawFlame, STREAK_ORANGE } from './PawFlame';
import { noteHoundStreak, streakShare, type HoundStreak, type StreakDayState } from './houndStreakApi';
import { patchHoundStreak } from './useHoundStreak';
import { PactCard } from '../pacts/PactCard';
import { usePact } from '../pacts/pactApi';

// Tapping the paw-flame in the top bar (HS3 and HS7 on the design canvas): the
// streak, the week, the three ways to keep today, freezes and what they are,
// the next stop and friends' streaks.

export type StreakGo = 'record' | 'games' | 'fasting' | 'breathe' | 'pairs';

const ICE = '#5aa9ff';

function weekday(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'narrow' });
}
function weekdayLong(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' });
}
const n = (x: number) => x.toLocaleString('en-US');

export function freezeEarnLine(s: HoundStreak): string {
  const parts: string[] = [];
  if (s.freezeDays > 0) parts.push(`every ${s.freezeDays} days you keep your streak`);
  if (s.freezeMove > 0) parts.push(`every ${n(s.freezeMove)} Move points`);
  // Every number is Admin's (hound_streak_config), so the words follow it.
  const hold = s.freezeMax > 0 ? ` You can hold ${s.freezeMax}.` : '';
  return parts.length ? `Earn one ${parts.join(', and one ')}.${hold}` : 'Freezes are off right now.';
}

export function HoundStreakSheet({
  s,
  startOnFreeze = false,
  onClose,
  onGo,
}: {
  s: HoundStreak;
  startOnFreeze?: boolean;
  onClose: () => void;
  onGo: (to: StreakGo) => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [freezeInfo, setFreezeInfo] = useState(startOnFreeze);
  const [sharing, setSharing] = useState(false);
  const ink = mode === 'dark' ? '#161826' : '#ffffff';
  // A pact on now (0519, the New Year pact first): its badges and paws.
  const { pact } = usePact();

  useEffect(() => {
    noteHoundStreak(startOnFreeze ? 'freeze_info' : 'sheet');
    if (s.freezeSaved) {
      noteHoundStreak('freeze_saved');
      patchHoundStreak({ freezeSaved: null });
    }
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (to: StreakGo) => {
    onClose();
    onGo(to);
  };

  const dot = (state: StreakDayState) => {
    if (state === 'kept') return <PawFlame size={22} solid ink={ink} />;
    if (state === 'freeze') return <SnowflakeIcon size={18} color={ICE} weight="bold" />;
    return null;
  };

  const nextFreeze = [
    s.daysToFreeze != null && s.freezeDays > 0 ? `in ${s.daysToFreeze} ${s.daysToFreeze === 1 ? 'day' : 'days'}` : null,
    s.moveToFreeze != null && s.freezeMove > 0 ? `${n(s.moveToFreeze)} more Move points` : null,
  ].filter(Boolean);

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          {freezeInfo ? (
            <View style={{ gap: 12 }}>
              <View style={styles.header}>
                {!startOnFreeze && (
                  <Pressable onPress={() => setFreezeInfo(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to your streak">
                    <CaretLeftIcon size={20} color={colors.text} />
                  </Pressable>
                )}
                <SnowflakeIcon size={30} color={ICE} weight="bold" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>What’s a freeze?</Text>
                  <Text style={styles.sub}>
                    You have {s.freezes} · you can hold {s.freezeMax}
                  </Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                  <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
                </Pressable>
              </View>
              <Text style={styles.body}>
                A freeze saves your streak on a day you miss. You don’t do anything: if a day goes by with nothing that keeps it, a
                freeze covers it by itself and your streak carries on.
              </Text>
              {[
                ['Earn one', freezeEarnLine(s).replace(/^Earn one /, '')],
                ['It holds your number,', 'it doesn’t add to it. Miss Wednesday on 20 days, and Thursday makes 21.'],
                ['Two misses in a row', `use two freezes. With none left, the streak starts again.`],
                ['Not for sale.', 'You earn them by showing up.'],
              ].map(([b, rest]) => (
                <View key={b} style={styles.bullet}>
                  <SnowflakeIcon size={15} color={ICE} weight="bold" style={{ marginTop: 3 }} />
                  <Text style={styles.bulletText}>
                    <Text style={styles.bold}>{b}</Text> {rest}
                  </Text>
                </View>
              ))}
              {nextFreeze.length > 0 && s.freezes < s.freezeMax && (
                <View style={styles.iceBox}>
                  <Text style={styles.bulletText}>Next freeze: {nextFreeze.join(', or ')}</Text>
                </View>
              )}
              <Pressable style={styles.primary} onPress={startOnFreeze ? onClose : () => setFreezeInfo(false)} accessibilityRole="button">
                <Text style={styles.primaryText}>Got it</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ gap: 12 }} bounces={false}>
              <View style={[styles.hero, { borderColor: withAlpha(STREAK_ORANGE, 0.4), backgroundColor: withAlpha(STREAK_ORANGE, 0.08) }]}>
                <View style={styles.header}>
                  <PawFlame size={48} solid={s.keptToday} glow ink={ink} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.big}>
                      {s.streak} {s.streak === 1 ? 'day' : 'days'}
                    </Text>
                    <Text style={styles.sub}>Your Hound streak · best {s.best}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.small}>Next stop</Text>
                    <Text style={styles.bold}>{s.nextStop.days} days</Text>
                    {s.nextStop.bones > 0 && <Text style={[styles.small, { color: colors.amber }]}>+{n(s.nextStop.bones)} Bones</Text>}
                  </View>
                  <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={{ alignSelf: 'flex-start' }}>
                    <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
                  </Pressable>
                </View>
                <View style={styles.week}>
                  {s.week.map((w) => (
                    <View key={w.day} style={styles.weekDay}>
                      <Text style={styles.small}>{weekday(w.day)}</Text>
                      <View
                        style={[
                          styles.weekDot,
                          w.state === 'kept' && { backgroundColor: withAlpha(STREAK_ORANGE, 0.16) },
                          w.state === 'freeze' && { backgroundColor: withAlpha(ICE, 0.2) },
                          w.state === 'today' && { borderWidth: 2, borderStyle: 'dashed', borderColor: STREAK_ORANGE },
                          w.state === 'missed' && { borderWidth: 1, borderColor: colors.divider },
                        ]}
                      >
                        {dot(w.state)}
                      </View>
                    </View>
                  ))}
                </View>
                {s.freezeSaved && (
                  <Text style={[styles.sub, { color: ICE }]}>A freeze saved your streak on {weekdayLong(s.freezeSaved)}.</Text>
                )}
                {s.streak >= 2 && (
                  <Pressable
                    onPress={() => {
                      noteHoundStreak('share');
                      setSharing(true);
                    }}
                    style={styles.shareLink}
                    accessibilityRole="button"
                    hitSlop={6}
                  >
                    <ShareNetworkIcon size={15} color={colors.accent} />
                    <Text style={[styles.small, { color: colors.accent, fontFamily: font.headingSemibold }]}>Share my streak</Text>
                  </Pressable>
                )}
              </View>

              {pact && <PactCard pact={pact} onMakePact={() => go('pairs')} />}

              <View style={styles.card}>
                {s.keptToday ? (
                  <View style={styles.row}>
                    <View style={[styles.rowIcon, { backgroundColor: withAlpha(colors.green, 0.18) }]}>
                      <CheckIcon size={20} color={colors.green} weight="bold" />
                    </View>
                    <Text style={[styles.rowTitle, { flex: 1 }]}>
                      Today’s kept{s.howToday === 'move' ? ' by moving' : s.howToday === 'game' ? ' by a game' : s.howToday === 'fast' ? ' by your fast' : s.howToday === 'calm' ? ' by a breath session' : ''}. See you tomorrow.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.pill}>
                      <Text style={styles.pillText}>Any one keeps today</Text>
                    </View>
                    <Row
                      styles={styles}
                      icon={<LightningIcon size={19} color="#5aa9ff" weight="fill" />}
                      tint="#5aa9ff"
                      title={`${n(s.moveFloor)} Move points`}
                      sub={`${n(s.moveToday)} so far · ${s.walk.replace(/\.$/, '').toLowerCase()}`}
                      button="Walk"
                      onPress={() => go('record')}
                    />
                    <Row
                      styles={styles}
                      icon={<TrophyIcon size={19} color="#a58cf0" weight="fill" />}
                      tint="#a58cf0"
                      title="A turn in any game"
                      sub="A ball, a shot, a run, the Daily Sniff"
                      button="Play"
                      onPress={() => go('games')}
                    />
                    <Row
                      styles={styles}
                      icon={<HourglassMediumIcon size={19} color={STREAK_ORANGE} weight="fill" />}
                      tint={STREAK_ORANGE}
                      title="Finish a fast"
                      sub="12 hours or more"
                      button="Fasting"
                      onPress={() => go('fasting')}
                    />
                    <Row
                      styles={styles}
                      icon={<WindIcon size={19} color="#4fc3b8" weight="bold" />}
                      tint="#4fc3b8"
                      title="A breath session"
                      sub="A minute or more of Breathe"
                      button="Breathe"
                      onPress={() => go('breathe')}
                    />
                  </>
                )}
              </View>

              <Pressable style={styles.card} onPress={() => setFreezeInfo(true)} accessibilityRole="button" accessibilityLabel="What's a freeze?">
                <View style={styles.row}>
                  <View style={[styles.rowIcon, { backgroundColor: withAlpha(ICE, 0.18) }]}>
                    <SnowflakeIcon size={20} color={ICE} weight="bold" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      {s.freezes} {s.freezes === 1 ? 'freeze' : 'freezes'} ready
                    </Text>
                    <Text style={styles.sub}>Saves a missed day by itself. {freezeEarnLine(s)}</Text>
                  </View>
                  <Text style={[styles.small, { color: colors.accent }]}>What’s a freeze? ›</Text>
                </View>
              </Pressable>

              {s.friends.length > 0 && (
                <View style={[styles.card, styles.friends]}>
                  <Text style={styles.sub}>Friends</Text>
                  <Text style={[styles.bulletText, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                    {s.friends
                      .slice(0, 5)
                      .map((f) => `${f.name} ${f.streak}`)
                      .join(' · ')}
                  </Text>
                </View>
              )}
              <Text style={[styles.small, { textAlign: 'center' }]}>Opening Hound or feeding your hound doesn’t count: it means you showed up.</Text>
            </ScrollView>
          )}
        </View>
      </View>
      {sharing && <ShareSheet content={streakShare(s)} onClose={() => setSharing(false)} />}
    </Modal>
  );
}

function Row({
  styles,
  icon,
  tint,
  title,
  sub,
  button,
  onPress,
}: {
  styles: ReturnType<typeof makeStyles>;
  icon: React.ReactNode;
  tint: string;
  title: string;
  sub: string;
  button: string;
  onPress: () => void;
}) {
  return (
    <View style={[styles.row, styles.rowLine]}>
      <View style={[styles.rowIcon, { backgroundColor: withAlpha(tint, 0.16) }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Pressable style={styles.go} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${button}: ${title}`}>
        <Text style={styles.goText}>{button}</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    shareLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingTop: 2 },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 16,
      paddingBottom: 34,
      maxHeight: '90%',
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    hero: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
    title: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    big: { fontFamily: font.headingSemibold, fontSize: 28, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.62) },
    small: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    bold: { fontFamily: font.headingSemibold, color: colors.text },
    body: { fontSize: 14.5, lineHeight: 21, color: withAlpha(colors.text, 0.88) },
    bullet: { flexDirection: 'row', gap: 10 },
    bulletText: { flex: 1, fontSize: 13.5, lineHeight: 19, color: withAlpha(colors.text, 0.88) },
    iceBox: { borderRadius: 12, padding: 10, backgroundColor: withAlpha(ICE, 0.1), borderWidth: 1, borderColor: withAlpha(ICE, 0.3), flexDirection: 'row' },
    week: { flexDirection: 'row' },
    weekDay: { flex: 1, alignItems: 'center', gap: 4 },
    weekDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    card: { borderRadius: 16, padding: 12, backgroundColor: withAlpha(colors.text, 0.05), gap: 4 },
    friends: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    pill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: withAlpha(STREAK_ORANGE, 0.16), marginBottom: 2 },
    pillText: { fontSize: 12, fontFamily: font.headingSemibold, color: STREAK_ORANGE },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    rowLine: { paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    rowTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    go: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: STREAK_ORANGE, alignItems: 'center', justifyContent: 'center' },
    goText: { fontFamily: font.headingSemibold, fontSize: 13, color: '#2a1200' },
    primary: { height: 46, borderRadius: 23, backgroundColor: STREAK_ORANGE, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
    primaryText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#2a1200' },
  });
}
