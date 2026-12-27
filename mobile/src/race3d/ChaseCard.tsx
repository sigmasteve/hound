import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CrosshairIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { pickChase, unpickChase, noteRaceChase, type ChaseState } from './raceChaseApi';
import { walkMinutes } from './raceTrail';

// The chase (0471, MR5-MR7): who you're chasing today and the day's head to
// head, who's chasing you, and tomorrow's pick. Catching someone is winning
// the day against them; passing them on the board still takes more in total.

export function ChaseCard({
  challengeId,
  state,
  me,
  totals,
  nameOf,
  word,
  onChanged,
  todayOf,
}: {
  challengeId: string;
  state: ChaseState;
  me: string;
  // Everyone's race total now, best first.
  totals: { id: string; total: number }[];
  nameOf: (id: string) => string;
  word: string;
  onChanged: () => void;
  // Each person's Move points today, for the leader's view of who's behind.
  todayOf?: (id: string) => number;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [picking, setPicking] = useState(false);
  const t = state.today;
  const mine = state.myPts;
  const theirs = t?.theirPts ?? 0;
  const ahead = mine > theirs;
  const chasers = state.chasers;
  const tom = state.tomorrow;
  const tagged = state.taggedTomorrow;
  const myTotal = totals.find((x) => x.id === me)?.total ?? 0;
  const nobodyAhead = !totals.some((x) => x.id !== me && x.total >= myTotal);
  // In front: who's chasing you today, or the one just behind when nobody
  // is (Steve's recording: "Nobody ahead to chase" over a pick button).
  const behind = totals.find((x, i) => i > 0 && totals[i - 1].id === me) ?? null;
  const rivals = chasers.length ? chasers.slice(0, 3).map((c) => ({ id: c.id, pts: c.pts })) : behind ? [{ id: behind.id, pts: todayOf?.(behind.id) ?? 0 }] : [];
  const topRival = Math.max(1, mine, ...rivals.map((r) => r.pts));

  const chasersLine = chasers.length
    ? `${nameOf(chasers[0].id)}${chasers.length > 1 ? ` and ${chasers.length - 1} more` : ''} ${chasers.length > 1 ? 'are' : 'is'} chasing you today${
        chasers.length === 1 ? ` · ${chasers[0].pts.toLocaleString()} to your ${mine.toLocaleString()}` : ''
      }.`
    : '';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <CrosshairIcon size={13} color="#ff8f8f" weight="bold" />
        <Text style={styles.kicker}>YOUR CHASE TODAY</Text>
        {state.record.caught > 0 && <Text style={styles.record}>Caught {state.record.caught}</Text>}
      </View>
      {t ? (
        <>
          <Text style={styles.title}>Out-move {nameOf(t.target)} today</Text>
          <Text style={styles.line}>
            {t.auto ? 'Just ahead of you. ' : ''}Win the day and you caught them: +{state.caughtBones} Bones. Passing them on the board still takes more in total.
          </Text>
          <View style={styles.bars}>
            <HeadBar label="You" pts={mine} max={Math.max(1, mine, theirs)} tint={ahead ? '#7fd39b' : '#ff8a3d'} styles={styles} />
            <HeadBar label={nameOf(t.target)} pts={theirs} max={Math.max(1, mine, theirs)} tint="#e5484d" styles={styles} />
          </View>
          <Text style={styles.foot}>
            {ahead
              ? `You're ${(mine - theirs).toLocaleString()} up today. Keep going.`
              : `${(theirs - mine + 1).toLocaleString()} ${word} to catch them (about ${Math.max(1, walkMinutes(theirs - mine + 1))} min of walking).`}
          </Text>
        </>
      ) : nobodyAhead ? (
        <>
          <Text style={styles.title}>You're in front</Text>
          <Text style={styles.line}>
            {behind ? `${nameOf(behind.id)} is ${(myTotal - behind.total).toLocaleString()} behind in total. ` : ''}
            {chasers.length ? 'Out-move who chases you today' : 'Out-move anyone who chases you'} and you held them off: +{state.heldBones} Bones.
          </Text>
          {rivals.length > 0 && (
            <View style={styles.bars}>
              <HeadBar label="You" pts={mine} max={topRival} tint="#7fd39b" styles={styles} />
              {rivals.map((r) => (
                <HeadBar key={r.id} label={nameOf(r.id)} pts={r.pts} max={topRival} tint={chasers.length ? '#e5484d' : withAlpha(colors.text, 0.45)} styles={styles} />
              ))}
            </View>
          )}
          <Text style={styles.foot}>{chasers.length ? `Today so far, ${word}.` : `Today so far, ${word}. Nobody's chasing you today yet.`}</Text>
        </>
      ) : (
        <>
          <Text style={styles.title}>Nobody to chase today</Text>
          <Text style={styles.line}>Pick someone ahead for tomorrow, or Hound picks whoever's just ahead.</Text>
        </>
      )}
      {chasersLine && !(nobodyAhead && !t) ? <Text style={styles.chasers}>{chasersLine}</Text> : null}
      {tagged.length > 0 && (
        <Text style={styles.chasers}>
          {nameOf(tagged[0])}
          {tagged.length > 1 ? ` and ${tagged.length - 1} more` : ''} tagged you for tomorrow.
        </Text>
      )}
      {state.canPick && !nobodyAhead && (
        <Pressable
          onPress={() => {
            noteRaceChase(challengeId, 'sheet');
            setPicking(true);
          }}
          style={styles.pick}
          accessibilityRole="button"
        >
          <Text style={styles.pickText}>{tom && !tom.auto ? `Tomorrow: ${nameOf(tom.target)} · Change` : "Pick tomorrow's chase"}</Text>
        </Pressable>
      )}
      {picking && (
        <ChasePickSheet
          challengeId={challengeId}
          me={me}
          totals={totals}
          nameOf={nameOf}
          word={word}
          picked={tom && !tom.auto ? tom.target : null}
          onClose={() => setPicking(false)}
          onDone={() => {
            setPicking(false);
            onChanged();
          }}
        />
      )}
    </View>
  );
}

function HeadBar({ label, pts, max, tint, styles }: { label: string; pts: number; max: number; tint: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.barRow}>
      <Text style={styles.barLabel} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.max(2, (pts / max) * 100)}%`, backgroundColor: tint }]} />
      </View>
      <Text style={styles.barNum}>{pts.toLocaleString()}</Text>
    </View>
  );
}

// Pick tomorrow's chase: anyone ahead of you, nearest first.
function ChasePickSheet({
  challengeId,
  me,
  totals,
  nameOf,
  word,
  picked,
  onClose,
  onDone,
}: {
  challengeId: string;
  me: string;
  totals: { id: string; total: number }[];
  nameOf: (id: string) => string;
  word: string;
  picked: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = totals.find((t) => t.id === me)?.total ?? 0;
  const ahead = totals
    .map((t, i) => ({ ...t, place: i + 1 }))
    .filter((t) => t.id !== me && t.total >= mine)
    .sort((a, b) => a.total - b.total);

  const run = async (id: string | null) => {
    setBusy(id ?? 'auto');
    setError(null);
    try {
      if (id) await pickChase(challengeId, id);
      else await unpickChase(challengeId);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      setBusy(null);
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.sheetTitle}>Who do you chase tomorrow?</Text>
              <Text style={styles.line}>Out-move them tomorrow and you caught them. They'll know you're coming.</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
            </Pressable>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 6 }}>
            {ahead.length === 0 && <Text style={styles.line}>Nobody's ahead of you. Tomorrow you're the one being chased.</Text>}
            {ahead.map((t) => {
              const gap = t.total - mine;
              return (
                <Pressable key={t.id} onPress={() => run(t.id)} disabled={!!busy} style={[styles.row, picked === t.id && styles.rowOn]} accessibilityRole="button">
                  <Text style={styles.place}>{t.place}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {nameOf(t.id)}
                    </Text>
                    <Text style={styles.rowSub}>
                      {gap.toLocaleString()} {word} ahead · about {Math.max(1, walkMinutes(gap))} min of walking
                    </Text>
                  </View>
                  {busy === t.id ? <ActivityIndicator /> : picked === t.id ? <Text style={styles.picked}>Picked</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={() => run(null)} disabled={!!busy} style={styles.auto} accessibilityRole="button">
            {busy === 'auto' ? <ActivityIndicator /> : <Text style={styles.autoText}>Let Hound pick (whoever's just ahead)</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 12, gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha('#e5484d', 0.35) },
    head: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.6, color: '#ff8f8f', flex: 1 },
    record: { fontFamily: font.headingSemibold, fontSize: 11, color: withAlpha(colors.text, 0.6) },
    title: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    line: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.75) },
    bars: { gap: 6, marginTop: 4 },
    barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    barLabel: { width: 64, fontFamily: font.headingSemibold, fontSize: 12, color: colors.text },
    bar: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.12) },
    barFill: { height: 10, borderRadius: 5 },
    barNum: { minWidth: 52, textAlign: 'right', fontFamily: font.headingSemibold, fontSize: 12, color: colors.text },
    foot: { fontSize: 12, color: withAlpha(colors.text, 0.7) },
    chasers: { fontSize: 12, fontFamily: font.headingSemibold, color: '#ff8f8f' },
    pick: { minHeight: 44, marginTop: 4, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha('#e5484d', 0.16) },
    pickText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 34, gap: 12 },
    sheetHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    sheetTitle: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    error: { fontSize: 13, color: '#ff8f8f' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: 12, paddingHorizontal: 10, backgroundColor: withAlpha(colors.text, 0.06) },
    rowOn: { backgroundColor: withAlpha('#e5484d', 0.18) },
    place: { width: 26, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.7) },
    rowName: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    rowSub: { fontSize: 12, color: withAlpha(colors.text, 0.65) },
    picked: { fontFamily: font.headingSemibold, fontSize: 12, color: '#ff8f8f' },
    auto: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: withAlpha(colors.text, 0.2) },
    autoText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
  });
}
