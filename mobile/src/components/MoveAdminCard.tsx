import { CHALLENGE_TYPES } from '../data/sampleData';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { TextField } from './TextField';
import { AdminNote } from './AdminParts';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getMoveHistoryOverview,
  getMoveOverview,
  getMoveGamesOverview,
  type MoveGameRow,
  getMoveHrConfig,
  getMoveHrOverview,
  getMoveDupsOverview,
  type MoveHrOverview,
  getMoveRates,
  getMoveSocialOverview,
  setMoveConfig,
  setMoveSocialConfig,
  SNACK_WINDOWS,
  type MoveOverview,
  type HrBand,
  type MoveRate,
  type MoveSocialOverview,
} from '../move/moveApi';
import { ACTIVITY_LABEL, ROUTINES } from '../move/move';

// Admin → Overview → Fitness → Move points (0270): who times sessions in
// Hound, routines and strength logs, new bests, where the week's workout
// minutes came from (a watch, by hand, timed in Hound), the strength goals
// people set, and Move points challenges.
export function moveSummary(d: MoveOverview): string {
  return `${d.timedPeople7d} timed in Hound this week · ${d.moveChallengesLive} Move points ${d.moveChallengesLive === 1 ? 'challenge' : 'challenges'} live`;
}

export function MoveAdminCard({ onLoaded }: { onLoaded?: (d: MoveOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<MoveOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Movement snacks and Move together (0275); null before it's run.
  const [social, setSocial] = useState<MoveSocialOverview | null>(null);
  // Move points challenges by game (0289); null before it's run.
  const [games, setGames] = useState<MoveGameRow[] | null>(null);
  // Who has looked at their last 30 days in Stats & records (0301).
  const [hist, setHist] = useState<{ viewers: number; viewers7d: number; views7d: number } | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  useFocusEffect(
    useCallback(() => {
      getMoveHistoryOverview()
        .then(setHist)
        .catch(() => setHist(null));
      getMoveGamesOverview()
        .then(setGames)
        .catch(() => setGames(null));
      getMoveOverview()
        .then((d) => {
          setData(d);
          setError(null);
          loaded.current?.(d);
        })
        .catch((e) =>
          setError(
            e instanceof Error && /admin_move_overview/.test(e.message)
              ? 'Run 0270_move_points.sql to see these numbers.'
              : e instanceof Error
                ? e.message
                : 'Could not load the Move numbers.',
          ),
        );
      getMoveSocialOverview()
        .then(setSocial)
        .catch(() => setSocial(null));
    }, []),
  );

  const m = data?.minutes7d;
  const allMin = m ? m.device + m.hand + m.hound : 0;
  const pct = (n: number) => (allMin ? `${Math.round((n / allMin) * 100)}%` : '—');
  const rows: [string, string][] = data
    ? [
        ['Have timed a session in Hound', `${data.timedPeople} · ${data.timedPeople7d} this week`],
        ['Guided routines / strength logs, 7 days', `${data.routines7d} / ${data.strengthLogs7d}`],
        [
          'Most-run routines',
          data.topRoutines.length ? data.topRoutines.map((r) => `${ROUTINES.find((x) => x.id === r.ref)?.short ?? r.ref} ${r.n}`).join(' · ') : '—',
        ],
        ['New bests, 7 days', `${data.prs7d}`],
        ['Looked at their last 30 days (Stats & records)', hist ? `${hist.viewers} ever · ${hist.viewers7d} this week` : '—'],
        ['People with a workout that earns points, 7 days', `${data.peopleWithActivity7d}`],
        [
          'Workout minutes, 7 days',
          m ? `${allMin.toLocaleString()}: watch ${pct(m.device)} · by hand ${pct(m.hand)} · timed in Hound ${pct(m.hound)}` : '—',
        ],
        [
          'Activities, 7 days',
          Object.entries(data.byActivity7d)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([k, n]) => `${ACTIVITY_LABEL[k] ?? k} ${n}`)
            .join(' · ') || '—',
        ],
        [
          'Strength goals set (a week)',
          Object.entries(data.goals)
            .sort((a, b) => Number(a[0]) - Number(b[0]))
            .map(([k, n]) => `${k}: ${n}`)
            .join(' · ') || 'None yet (2 to start)',
        ],
        ['Move points challenges', `${data.moveChallengesLive} live · ${data.moveChallenges} ever`],
        ...(games && games.length > 0
          ? ([
              [
                'Move points challenges by game',
                games
                  .map((g) => `${CHALLENGE_TYPES.find((t) => t.id === g.kind)?.name ?? g.kind} ${g.challenges}${g.live ? ` (${g.live} live)` : ''} · ${g.people} people${g.global ? ` · ${g.global} Global` : ''}`)
                  .join('\n'),
              ],
            ] as [string, string][])
          : []),
        ['By hand, per day', `${data.handCapMin} min: the limit for Log a workout, and what counts for Move points (Bones → Move points)`],
        ...(social
          ? ([
              [
                'Movement snacks: nudges on',
                `${social.snacksOn}${
                  Object.keys(social.snackWindows).length
                    ? ` · ${SNACK_WINDOWS.map((w) => `${w.label} ${social.snackWindows[w.id] ?? 0}`).join(' · ')}`
                    : ''
                }`,
              ],
              [
                'Movement snacks, 7 days',
                `${social.snacks7d} started (${social.snacksNudge7d} from a nudge) · ${social.snacksDone7d} done by ${social.snackPeople7d} · ${social.snackBones7d} Bones · ${social.snacksTried} ever tried`,
              ],
              [
                'Move together, 7 days',
                `${social.packs7d} started · ${social.packsPaid7d} where everyone finished · ${social.packPeople7d} took part · ${social.packBones7d} Bones · ${social.packTried} ever`,
              ],
              [
                'Move together routines, 7 days',
                Object.entries(social.packRoutines7d)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, n]) => `${k} ${n}`)
                  .join(' · ') || '—',
              ],
            ] as [string, string][])
          : []),
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Move points</Text>
      <Text style={styles.footNote}>
        Steps plus every workout, by how hard it is. Timed in Hound (guided routines, strength logs) or from a watch counts in full; by hand, up to the
        daily cap.
      </Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))
      )}
    </Card>
  );
}

// Admin → Bones → Move points: points a minute for each activity, and the
// minutes by hand that count a day. Changes apply to what's recorded after.
export function MoveRatesCard() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [rates, setRates] = useState<MoveRate[] | null>(null);
  const [input, setInput] = useState<Record<string, string>>({});
  const [cap, setCap] = useState('120');
  // Movement snacks and Move together (0275): null before it's run.
  const [social, setSocial] = useState<Record<string, string> | null>(null);
  // A workout with no type, by heart rate (0280): null before it's run.
  const [hr, setHr] = useState<{ walk: string; bands: BandInput[]; cardio: BandInput[] | null } | null>(null);
  // Short workouts by heart rate (0362): null before it's run.
  const [short, setShort] = useState<{ min: string; cap: string } | null>(null);
  // Rides by heart rate (0292): null before it's run.
  const [hrOv, setHrOv] = useState<MoveHrOverview | null>(null);
  // One session from two apps, counted once (0293): null before it's run.
  const [dups, setDups] = useState<{ dups7d: number; people7d: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getMoveRates()
        .then(({ rates: r, handCapMin }) => {
          setRates(r);
          setInput(Object.fromEntries(r.map((x) => [x.activity, String(x.perMin)])));
          setCap(String(handCapMin));
          setError(null);
        })
        .catch((e) => setError(e instanceof Error && /move_rates/.test(e.message) ? 'Run 0270_move_points.sql to set these.' : 'Could not load the rates.'));
      getMoveHrConfig()
        .then((c) =>
          setHr(c ? { walk: String(c.walkSpm), bands: toInput(c.bands), cardio: c.cardioBands ? toInput(c.cardioBands) : null } : null),
        )
        .catch(() => setHr(null));
      getMoveHrConfig()
        .then((c) => setShort(c?.short ? { min: String(c.short.min), cap: String(c.short.cap) } : null))
        .catch(() => setShort(null));
      getMoveHrOverview()
        .then(setHrOv)
        .catch(() => setHrOv(null));
      getMoveDupsOverview()
        .then(setDups)
        .catch(() => setDups(null));
      getMoveSocialOverview()
        .then((o) =>
          setSocial({
            snack_steps: String(o.config.snackSteps),
            snack_minutes: String(o.config.snackMinutes),
            snack_bones: String(o.config.snackBones),
            snack_max_day: String(o.config.snackMaxDay),
            together_bones: String(o.config.togetherBones),
          }),
        )
        .catch(() => setSocial(null));
    }, []),
  );

  const save = async () => {
    if (!rates) return;
    const out: Record<string, number> = {};
    for (const r of rates) {
      const n = whole(input[r.activity]);
      if (!Number.isInteger(n) || n < 0 || n > 1000) {
        setError(`Enter whole points a minute (0 to 1,000) for “${r.label}”.`);
        return;
      }
      if (n !== r.perMin) out[r.activity] = n;
    }
    const c = whole(cap);
    if (!Number.isInteger(c) || c < 0 || c > 1440) {
      setError('Enter whole minutes by hand, 0 to 1,440.');
      return;
    }
    const socialOut: Record<string, number> = {};
    if (social) {
      const limits: Record<string, [number, number, string]> = {
        snack_steps: [50, 5000, 'Snack steps'],
        snack_minutes: [3, 60, 'Snack minutes'],
        snack_bones: [0, 100, 'Bones a snack'],
        snack_max_day: [0, 10, 'Paid snacks a day'],
        together_bones: [0, 200, 'Move together Bones'],
      };
      for (const [k, [lo, hi, name]] of Object.entries(limits)) {
        const n = whole(social[k]);
        if (!Number.isInteger(n) || n < lo || n > hi) {
          setError(`${name}: a whole number, ${lo} to ${hi}.`);
          return;
        }
        socialOut[k] = n;
      }
    }
    let hrOut: { hrWalkSpm: number; hrBands: HrBand[]; hrCardioBands?: HrBand[] } | null = null;
    if (hr) {
      const w = whole(hr.walk);
      if (!Number.isInteger(w) || w < 20 || w > 200) {
        setError('Steps a minute for walking: a whole number, 20 to 200.');
        return;
      }
      const bands = parseBands(hr.bands, 'Each heart-rate level', 'Heart-rate levels');
      if (typeof bands === 'string') {
        setError(bands);
        return;
      }
      const cardio = hr.cardio ? parseBands(hr.cardio, 'Each cycling level', 'Cycling levels') : undefined;
      if (typeof cardio === 'string') {
        setError(cardio);
        return;
      }
      hrOut = { hrWalkSpm: w, hrBands: bands, ...(cardio ? { hrCardioBands: cardio } : {}) };
    }
    let shortOut: { shortMin: number; shortCap: number } | null = null;
    if (short) {
      const sm = whole(short.min);
      const sc = whole(short.cap);
      if (!Number.isInteger(sm) || sm < 0 || sm > 60) {
        setError('Short workouts: whole minutes, 0 to 60.');
        return;
      }
      if (!Number.isInteger(sc) || sc < 0 || sc > 1000) {
        setError('A short workout’s most a minute: a whole number, 0 to 1,000.');
        return;
      }
      shortOut = { shortMin: sm, shortCap: sc };
    }
    setSaving(true);
    setError(null);
    try {
      await setMoveConfig({ rates: out, handCapMin: c, ...(hrOut ?? {}), ...(shortOut ?? {}) });
      if (social) await setMoveSocialConfig(socialOut);
      setRates(rates.map((r) => (out[r.activity] !== undefined ? { ...r, perMin: out[r.activity] } : r)));
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Move points</Text>
      <AdminNote
        short="Points a minute for each activity. 1 point = 1 step's worth."
        more="Started at 100 × MET ÷ 3.5, so a brisk walk earns what its steps do. Walking, running and hiking stay 0: their steps already count. A workout keeps the rate it was recorded with, so a change applies to what's recorded after it."
      />
      {dups && (
        <Text style={styles.footNote}>
          {dups.dups7d === 0
            ? 'No workout recorded by two apps this week.'
            : `This week: ${dups.dups7d} ${dups.dups7d === 1 ? 'workout' : 'workouts'} recorded by a second app (${dups.people7d} ${dups.people7d === 1 ? 'person' : 'people'}), counted once.`}
        </Text>
      )}
      {error && <Text style={styles.loadError}>{error}</Text>}
      {!rates ? (
        !error && <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          {rates.map((r) => (
            <TextField
              key={r.activity}
              label={r.label}
              value={input[r.activity] ?? ''}
              onChangeText={(v) => {
                setInput({ ...input, [r.activity]: v });
                setSaved(false);
              }}
              keyboardType="number-pad"
            />
          ))}
          <TextField
            label="By hand: minutes a day (the limit for Log a workout)"
            value={cap}
            onChangeText={(v) => {
              setCap(v);
              setSaved(false);
            }}
            keyboardType="number-pad"
          />
          {hr && (
            <>
              <Text style={[text.h4, { marginTop: 6 }]}>Workouts with no type, by heart rate</Text>
              <AdminNote
                short="An “Other” workout from a watch, minute by minute: walking minutes earn nothing more, the rest by heart rate above resting."
                more="iPhone only for now (Android needs a new build for heart rate). A minute with at least the steps below is walking: its steps already count. Any other minute earns the points of the highest level its heart rate reaches above the person's resting heart rate (a steady baseline: the lower of the last 14 days' and the last 3 days' middle reading, never the latest one); under the first level, nothing. A minute with no heart rate earns “Anything else”'s rate. Changes apply to recent workouts when the phone next syncs."
              />
              <TextField
                label="Steps a minute that make a minute walking"
                value={hr.walk}
                onChangeText={(v) => {
                  setHr({ ...hr, walk: v });
                  setSaved(false);
                }}
                keyboardType="number-pad"
              />
              <BandsEditor
                bands={hr.bands}
                onChange={(bands) => {
                  setHr({ ...hr, bands });
                  setSaved(false);
                }}
              />
              {hr.cardio && (
                <>
                  <Text style={[text.h4, { marginTop: 6 }]}>Rides, by heart rate</Text>
                  <AdminNote
                    short="Cycling and Spin class from a watch or Health, minute by minute on these levels instead of the flat rate."
                    more="On a bike the heart rate follows the effort as it does walking, so these start where a brisk walk's heart rate (40 above resting) earns a brisk walk's 100 a minute. Walking minutes earn nothing more, and a minute with no heart rate earns the activity's rate above. A ride with no heart rate at all (no watch or strap, or Android until a build adds heart rate) keeps that rate. iPhone only for now. Changes apply to recent rides when the phone next syncs."
                  />
                  {hrOv && (
                    <Text style={styles.footNote}>
                      {hrOv.rides7d === 0
                        ? 'No rides this week.'
                        : `This week: ${hrOv.rides7d} ${hrOv.rides7d === 1 ? 'ride' : 'rides'} by ${hrOv.people7d} ${hrOv.people7d === 1 ? 'person' : 'people'}, ${hrOv.byHr7d} by heart rate${hrOv.ptsMinHr != null ? ` (${hrOv.ptsMinHr} a minute)` : ''}${hrOv.ptsMinFlat != null ? `, ${hrOv.rides7d - hrOv.byHr7d} at the flat rate (${hrOv.ptsMinFlat} a minute)` : ''}.`}
                    </Text>
                  )}
                  <BandsEditor
                    bands={hr.cardio}
                    onChange={(cardio) => {
                      setHr({ ...hr, cardio });
                      setSaved(false);
                    }}
                  />
                </>
              )}
              {short && (
                <>
                  <Text style={[text.h4, { marginTop: 6 }]}>Short workouts, by heart rate</Text>
                  <AdminNote
                    short="A ride or workout scored by heart rate that's shorter than this earns at most this a minute (0362)."
                    more="A cooldown after a hard ride still has the ride's heart rate, so it scored like the ride (a 5-minute cooldown earned 750). Capped at a brisk walk's 100 a minute, it's 500, about what walking for 5 minutes gives. Longer workouts are scored as before. Changes apply to recent workouts too."
                  />
                  <TextField
                    label="Shorter than (minutes)"
                    value={short.min}
                    onChangeText={(v) => {
                      setShort({ ...short, min: v });
                      setSaved(false);
                    }}
                    keyboardType="number-pad"
                  />
                  <TextField
                    label="Earns at most (Move points a minute)"
                    value={short.cap}
                    onChangeText={(v) => {
                      setShort({ ...short, cap: v });
                      setSaved(false);
                    }}
                    keyboardType="number-pad"
                  />
                </>
              )}
            </>
          )}
          {social && (
            <>
              <Text style={[text.h4, { marginTop: 6 }]}>Movement snacks</Text>
              {(
                [
                  ['snack_steps', 'Steps in a snack'],
                  ['snack_minutes', 'Minutes to do them'],
                  ['snack_bones', 'Bones a snack'],
                  ['snack_max_day', 'Snacks a day that pay'],
                ] as const
              ).map(([k, label]) => (
                <TextField
                  key={k}
                  label={label}
                  value={social[k]}
                  onChangeText={(v) => {
                    setSocial({ ...social, [k]: v });
                    setSaved(false);
                  }}
                  keyboardType="number-pad"
                />
              ))}
              <Text style={[text.h4, { marginTop: 6 }]}>Move together</Text>
              <TextField
                label="Bones each when everyone finishes"
                value={social.together_bones}
                onChangeText={(v) => {
                  setSocial({ ...social, together_bones: v });
                  setSaved(false);
                }}
                keyboardType="number-pad"
              />
            </>
          )}
          {saved && !error && <Text style={styles.success}>Saved.</Text>}
          <Button label={saving ? 'Saving…' : 'Save'} variant="primary" disabled={saving} onPress={save} />
        </>
      )}
    </Card>
  );
}

type BandInput = { from: string; perMin: string };
const toInput = (bands: HrBand[]): BandInput[] => bands.map((b) => ({ from: String(b.from), perMin: String(b.perMin) }));

function parseBands(list: BandInput[], each: string, all: string): HrBand[] | string {
  const out: HrBand[] = [];
  for (const b of list) {
    const from = whole(b.from);
    const perMin = whole(b.perMin);
    if (!Number.isInteger(from) || from < 0 || from > 150 || !Number.isInteger(perMin) || perMin < 0 || perMin > 1000) {
      return `${each}: whole bpm above resting (0 to 150) and points a minute (0 to 1,000).`;
    }
    if (out.length > 0 && from <= out[out.length - 1].from) return `${all} go up: each starts above the one before.`;
    out.push({ from, perMin });
  }
  return out;
}

// Heart-rate levels: from this many bpm above resting, this many points a
// minute.
function BandsEditor({ bands, onChange }: { bands: BandInput[]; onChange: (b: BandInput[]) => void }) {
  return (
    <>
      {bands.map((b, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <TextField
              label={`Level ${i + 1}: bpm above resting`}
              value={b.from}
              onChangeText={(v) => onChange(bands.map((x, j) => (j === i ? { ...x, from: v } : x)))}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Points a minute"
              value={b.perMin}
              onChangeText={(v) => onChange(bands.map((x, j) => (j === i ? { ...x, perMin: v } : x)))}
              keyboardType="number-pad"
            />
          </View>
        </View>
      ))}
    </>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    success: { fontSize: 12.5, color: colors.green },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}

// A box's whole number; an empty box is NaN, never 0 (Dec 2026: an empty
// stretching box saved as 0 a minute, and a 30-minute stretch earned 0).
function whole(v: string | undefined): number {
  const t = (v ?? '').trim();
  return t === '' ? NaN : Number(t);
}
