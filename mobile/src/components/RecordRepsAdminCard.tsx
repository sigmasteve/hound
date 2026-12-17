import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { adminSetRepConfig, getRecordRepsOverview, getRepConfig, type RecordRepsOverview } from '../record/recordApi';
import { EXERCISES } from '../reps/repCount';

// Admin → Overview → Fitness → Record & reps (0317): who records walks,
// runs, hikes and rides from Hound, who counts reps and how, what went
// wrong, and the camera's pose model (its address, and on or off).
export function RecordRepsAdminCard({ onLoaded }: { onLoaded?: (d: RecordRepsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<RecordRepsOverview | null | undefined>(undefined);
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  // Move points a rep (0373), as typed, and as saved.
  const [perRep, setPerRep] = useState<Record<string, string>>({});
  const [savedPerRep, setSavedPerRep] = useState<Record<string, number>>({});

  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const load = useCallback(() => {
    getRepConfig().then((c) => {
      if (!c) return;
      setSavedPerRep(c.perRep);
      setPerRep(Object.fromEntries(Object.entries(c.perRep).map(([k, v]) => [k, String(v)])));
    });
    getRecordRepsOverview().then((d) => {
      setData(d);
      if (d) {
        setUrl(d.config.poseModelUrl);
        onLoadedRef.current?.(d);
      }
    });
  }, []);
  useFocusEffect(load);

  const save = async (nextUrl: string | null, camera: boolean | null) => {
    setSaving(true);
    try {
      await adminSetRepConfig(nextUrl, camera);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (data === null)
    return (
      <Card elevated={false}>
        <Text style={styles.warn}>Run 0317_record_and_reps.sql to see these numbers.</Text>
      </Card>
    );
  const r = data.record;
  const p = data.reps;
  const kinds = (['walk', 'run', 'hike', 'ride'] as const).filter((k) => r.byKind[k]);
  const ev = Object.entries(p.events7d);
  const rows: [string, string][] = [
    ['Recorded an activity, ever', `${r.tried}`],
    ['Recorded this week', `${r.people7d} people · ${r.started7d} started · ${r.cancelled7d} thrown away`],
    ...kinds.map((k): [string, string] => [`${k[0].toUpperCase()}${k.slice(1)}s this week`, `${r.byKind[k].count} by ${r.byKind[k].people} · ${r.byKind[k].miles} mi · ${r.byKind[k].minutes} min`]),
    ['Saved to Health too, this week', `${r.healthSaved7d}`],
    ['Looked back at past ones this week', `${r.pastPeople7d} people`],
    ...(data.pings
      ? [['Pace pings', `${data.pings.heard} heard a split (${data.pings.heard7d} this week) · ${data.pings.splits.toLocaleString()} splits · ${data.pings.muted} muted them`] as [string, string]]
      : []),
    ...(data.auto
      ? [['Auto-pause this week', `On for ${data.auto.on7d} (${data.auto.people7d} people), off for ${data.auto.off7d} · ${data.auto.stops7d} stops in ${data.auto.withStops7d} · ${data.auto.pausedMin7d} min paused`] as [string, string]]
      : []),
    ...(data.watch
      ? [['Recorded on the Apple Watch (1.4.1)', `${data.watch.workouts7d} this week by ${data.watch.people7d} ${data.watch.people7d === 1 ? 'person' : 'people'} · ${data.watch.miles7d} mi, ${data.watch.minutes7d} min${Object.keys(data.watch.byKind7d).length ? ` · ${Object.entries(data.watch.byKind7d).map(([k, n]) => `${k} ${n}`).join(' · ')}` : ''} · ${data.watch.workouts} ever by ${data.watch.people}`] as [string, string]]
      : []),
    ['Live on the lock screen this week', `${r.live7d} (iPhone ${r.liveIos7d}, Android ${r.liveAndroid7d}) · ${r.liveTaps7d} taps by ${r.liveTapPeople7d} ${r.liveTapPeople7d === 1 ? 'person' : 'people'}`],
    ['Routes shared', `${r.shared7d} this week · ${r.sharedPeople} people ever`],
    ['Counted reps, ever', `${p.tried}`],
    ['Counted reps this week', `${p.people7d} people · ${p.sets7d} sets · ${p.reps7d.toLocaleString()} reps`],
    ['How sets were counted', `Camera ${p.cameraSets7d} · Phone’s motion ${p.motionSets7d}`],
    ['Sets fixed with −1 / +1', `${p.adjustedSets7d} of ${p.sets7d}`],
    // 0348: the hound coach.
    ['Coach this week (sets)', (['hype', 'drill', 'roast'] as const).map((c) => `${{ hype: 'Hype', drill: 'Drill sergeant', roast: 'Roast me' }[c]} ${p.coach7d[c]?.sets ?? 0}`).join(' · ')],
    ['Picked a coach other than Hype, ever', `${p.coachChangedPeople} ${p.coachChangedPeople === 1 ? 'person' : 'people'}`],
    ['Reps too shallow to count this week', `${p.shallow7d}`],
    ['Sets counted across the room', `${p.acrossSets7d}`],
    ['Sets with the barks off', `${p.quietSets7d}`],
    ['Coach out loud (1.4.0)', `${p.voiceSets7d} sets · ${p.voicePeople7d} people · off ${p.voiceOffSets7d}`],
    ['Top exercises', p.exercises7d.length ? p.exercises7d.map((e) => `${e.exercise} ${e.sets}`).join(' · ') : '–'],
    ['Problems this week', ev.length ? ev.map(([k, n]) => `${k.replace('_', ' ')} ${n}`).join(' · ') : 'None'],
  ];
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Record & reps</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <View style={styles.row}>
        <View style={styles.switchRow}>
          <Text style={[styles.value, { flex: 1 }]}>Count with the camera</Text>
          <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={data.config.cameraEnabled} disabled={saving} onValueChange={(v) => save(null, v)} accessibilityLabel="Count with the camera" />
        </View>
        <Text style={styles.label}>The pose model (MoveNet Lightning, .tflite), downloaded once by each phone</Text>
        <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel="Pose model address" />
        {url !== data.config.poseModelUrl && (
          <Pressable onPress={() => save(url.trim(), null)} disabled={saving} style={styles.btn} accessibilityRole="button">
            <Text style={styles.btnText}>{saving ? 'Saving…' : 'Save the address'}</Text>
          </Pressable>
        )}
      </View>
      {Object.keys(savedPerRep).length > 0 && (
        // 0373: Count reps earns by the rep (Steve: "it should be based on
        // reps not time"), at most a rep a second of the session.
        <View style={styles.row}>
          <Text style={styles.value}>Move points a rep</Text>
          <Text style={styles.label}>What Count reps pays for each rep (a step is 1), at most a rep a second. Anything not listed earns Other's.</Text>
          {[...EXERCISES.map((e) => e.name), 'other'].map((name) => (
            <View key={name} style={styles.switchRow}>
              <Text style={[styles.label, { flex: 1, fontSize: 14 }]}>{name === 'other' ? 'Other' : name}</Text>
              <TextInput
                value={perRep[name] ?? ''}
                onChangeText={(v) => setPerRep((p) => ({ ...p, [name]: v.replace(/[^0-9]/g, '') }))}
                keyboardType="number-pad"
                style={[styles.input, { width: 64, textAlign: 'center', fontSize: 15 }]}
                accessibilityLabel={`Move points a rep, ${name}`}
              />
            </View>
          ))}
          {[...EXERCISES.map((e) => e.name), 'other'].some((n) => (perRep[n] ?? '') !== String(savedPerRep[n] ?? '')) && (
            <Pressable
              onPress={async () => {
                const changed = Object.fromEntries(
                  [...EXERCISES.map((e) => e.name), 'other']
                    .filter((n) => perRep[n] !== '' && perRep[n] != null && Number(perRep[n]) !== savedPerRep[n])
                    .map((n) => [n, Number(perRep[n])]),
                );
                setSaving(true);
                try {
                  await adminSetRepConfig(null, null, changed);
                  load();
                } catch (e) {
                  Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
                } finally {
                  setSaving(false);
                }
              }}
              disabled={saving}
              style={styles.btn}
              accessibilityRole="button"
            >
              <Text style={styles.btnText}>{saving ? 'Saving…' : 'Save the points'}</Text>
            </Pressable>
          )}
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    warn: { fontSize: 12.5, color: colors.amber },
    row: { gap: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    input: { minHeight: 44, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, color: colors.text },
    btn: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center', backgroundColor: colors.accent },
    btnText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14 },
  });
}
