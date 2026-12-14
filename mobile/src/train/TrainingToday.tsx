import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CheckIcon, FlagCheckeredIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { onAppSynced } from '../challenges/appSync';
import { distanceUnit } from '../units/distance';
import { sectionCard, sectionColor } from '../home/sections';
import { distText, finishClock, paceClock } from './plan';
import { cachedRaceState, getRaceState, noteRacePlan, onRaceState, setCoachWorkout, type RaceState } from './trainApi';
import { raceTitle, shortDay, todayTraining } from './trainView';

// Today's card while you're training for a race (0404; Rt3 of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY), under Your day: the day's
// workout and its target, Start with Hound (Record, coached) or I'll use my
// watch (the run ticks it when it syncs), or the rest day and what's next.
// Only for someone with a plan; the race's finish shows here for 14 days.

export function TrainingToday({ onOpen, onRecord }: { onOpen: () => void; onRecord: () => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [s, setS] = useState<RaceState | null>(cachedRaceState());
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    const load = () => getRaceState().catch(() => {});
    load();
    const off1 = onRaceState(setS);
    const off2 = onAppSynced(load);
    return () => {
      off1();
      off2();
    };
  }, []);

  const t = todayTraining(s);
  if (!s?.plan || !t) return null;
  const p = s.plan;
  const c = sectionColor('day', mode);
  const done = p.status === 'done';
  const w = t.today;
  const run = w && w.kind !== 'strength';

  return (
    <Pressable onPress={onOpen} style={[styles.card, sectionCard('day', colors, mode)]} accessibilityRole="button" accessibilityLabel={`Training for ${raceTitle(p)}`}>
      <View style={styles.row}>
        <FlagCheckeredIcon size={16} color={c} weight="bold" />
        <Text style={[styles.kicker, { color: c }]}>{done ? 'FINISHED' : p.status === 'paused' ? 'TRAINING · PAUSED' : `TRAINING · WEEK ${t.week}`}</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.small} numberOfLines={1}>
          {raceTitle(p)}
          {!done && t.daysToRace != null && t.daysToRace > 0 ? ` · ${t.daysToRace} day${t.daysToRace === 1 ? '' : 's'}` : ''}
        </Text>
      </View>
      {done ? (
        <Text style={styles.title}>
          {p.finish_s ? `You ran it in ${finishClock(p.finish_s)}` : 'You ran it!'} · +{s.finish_bones} Bones and the Finisher medal
        </Text>
      ) : w && w.done ? (
        <View style={styles.row}>
          <CheckIcon size={18} color={colors.green} weight="bold" />
          <Text style={[styles.title, { flex: 1 }]}>
            {w.title}: done{w.done_mi ? `, ${distText(w.done_mi, unit)}` : ''}
          </Text>
        </View>
      ) : w && p.status === 'active' ? (
        <>
          <Text style={styles.title}>{w.kind === 'race' ? `Race day! ${raceTitle(p)}` : w.title}</Text>
          {run ? (
            <Text style={styles.small}>
              {w.target.hr_max ? `Heart rate under ${w.target.hr_max}` : ''}
              {w.target.hr_max && w.target.pace_s ? ' or about ' : w.target.pace_s ? 'About ' : ''}
              {w.target.pace_s ? `${paceClock(w.target.pace_s, unit)} /${unit}` : ''}
              {w.kind === 'easy' || w.kind === 'long' ? '. Conversation pace.' : '.'}
            </Text>
          ) : (
            <Text style={styles.small}>A strength routine from Move, or your own at the gym.</Text>
          )}
          {run ? (
            watching ? (
              <Text style={styles.small}>When it syncs from your watch, Hound ticks it by itself.</Text>
            ) : (
              <View style={styles.two}>
                <Pressable
                  onPress={async () => {
                    noteRacePlan('start_hound');
                    await setCoachWorkout(w);
                    onRecord();
                  }}
                  style={[styles.primary, { flex: 1 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryText}>▶ Start with Hound</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    noteRacePlan('watch');
                    setWatching(true);
                  }}
                  style={[styles.secondary, { flex: 1 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryText}>I’ll use my watch</Text>
                </Pressable>
              </View>
            )
          ) : null}
        </>
      ) : (
        <Text style={styles.title}>
          {p.status === 'paused' ? 'Paused: back whenever you are' : 'Rest day'}
          {t.next && p.status === 'active' ? ` · next: ${t.next.title}, ${shortDay(t.next.day, s.today!)}` : ''}
        </Text>
      )}
      {!done && t.weekMi > 0 && (
        <View style={styles.row}>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: c, width: `${Math.min(100, (t.weekDoneMi / t.weekMi) * 100)}%` }]} />
          </View>
          <Text style={styles.small}>
            {distText(t.weekDoneMi, unit).replace(` ${unit}`, '')} of {distText(t.weekMi, unit)} this week
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 20, padding: 14, gap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    two: { flexDirection: 'row', gap: 8 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8 },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65), flexShrink: 1 },
    title: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.12) },
    fill: { height: 6, borderRadius: 3 },
    primary: { minHeight: 44, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    secondary: { minHeight: 44, borderRadius: 14, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
