import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ArrowLeftIcon, MoonStarsIcon, PauseIcon, PlayIcon, SpeakerHighIcon, SpeakerSlashIcon } from 'phosphor-react-native';
import { HomeButton } from '../components/HomeButton';
import { MusicButtons } from '../components/MusicButtons';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { font, withAlpha } from '../theme/tokens';
import { useStayAwake } from '../lib/stayAwake';
import { StretchHound, useStretchHoundName } from '../move/StretchHound';
import { clockMS } from '../move/move';
import { SOUNDS, SOUND_ONLY, STILL_INDIGO, TIMERS, afterTitle, plannedSeconds, sessionOf, type StillSound, type StillVoice } from './sessions';
import { CAN_SPEAK, DEFAULT_PREFS, getStillPrefs, pauseSound, setSoundLevel, setStillPrefs, speak, startSound, stopSound, stopVoice, type StillPrefs } from './stillAudio';
import { cancelStill, finishStill, setPlayingStill, startStill, type StillFinish } from './stillApi';

// A Be still session (S2-S5 on the design canvas): pick the voice, the sound
// under it and when the sound stops; then the words (and the phone's voice on
// 1.4.0) over your hound asleep, a calm breath ring for the wind-downs, the
// screen going dark after 30 s for sleep (a dim clock and when the sound
// stops; a tap brings it back), the sound fading over its last 2 minutes, and
// in the end calm minutes, the day's Bones and this month's nights. Always the
// night look, whatever Hound's theme.

const NIGHT = {
  bg: '#0e1024',
  card: '#181b38',
  text: '#e7e8fb',
  dim: 'rgba(231,232,251,0.6)',
  faint: 'rgba(231,232,251,0.12)',
};
const DIM_AFTER_S = 30;
const FADE_S = 120;

export function BeStillSessionScreen({
  sessionId,
  sport,
  place,
  onBack,
}: {
  sessionId: string;
  // "After your workout": the day's last workout's sport, for its title.
  sport?: 'run' | 'ride' | 'lift' | null;
  place?: string;
  onBack: () => void;
}) {
  const styles = useMemo(() => makeStyles(), []);
  const s = sessionOf(sessionId);
  const name = useStretchHoundName();
  const title = s.id === 'after' ? afterTitle(sport ?? null) : s.title;
  const soundOnly = s.minutes === 0;
  const lines = useMemo(() => s.lines(name === 'your hound' ? 'Your hound' : name), [s, name]);

  const [prefs, setPrefs] = useState<StillPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    getStillPrefs().then(setPrefs);
  }, []);
  const pick = (p: Partial<StillPrefs>) => {
    const n = { ...prefs, ...p };
    setPrefs(n);
    setStillPrefs(n);
  };
  const timerMin = soundOnly ? prefs.soundMin : prefs.timer;
  const planned = plannedSeconds(s, timerMin);

  const [id, setId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [pausedMs, setPausedMs] = useState(0);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [touchedAt, setTouchedAt] = useState(Date.now());
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StillFinish | null>(null);
  const lockedMs = useRef(0);
  const bgAt = useRef<number | null>(null);
  const said = useRef(-1);
  const idRef = useRef<string | null>(null);
  const elapsedRef = useRef(0);

  const going = !!startedAt && !result;
  const elapsed = startedAt ? Math.max(0, ((pausedAt ?? now) - startedAt - pausedMs) / 1000) : 0;
  elapsedRef.current = elapsed;
  // A sleep session goes dark after 30 s of no touch; a wind-down only dims.
  const idle = going && !pausedAt && (now - touchedAt) / 1000 > DIM_AFTER_S;
  const dark = idle && s.kind === 'sleep';
  // The screen stays on for a wind-down (the words are on it), and for sleep
  // only where the phone can't play on locked (1.3.0).
  useStayAwake(going && (s.kind === 'wind' || !CAN_SPEAK));

  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [going]);

  // Time with the phone locked or Hound in the background.
  useEffect(() => {
    if (!going) return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        if (bgAt.current) lockedMs.current += Date.now() - bgAt.current;
        bgAt.current = null;
        setNow(Date.now());
        setTouchedAt(Date.now());
      } else if (!bgAt.current) bgAt.current = Date.now();
    });
    return () => sub.remove();
  }, [going]);

  // The line for now; the voice says each as it comes.
  const lineIdx = useMemo(() => {
    let k = -1;
    for (let i = 0; i < lines.length; i++) if (lines[i][0] <= elapsed) k = i;
    return k;
  }, [lines, elapsed]);
  useEffect(() => {
    if (!going || pausedAt || lineIdx < 0 || lineIdx === said.current) return;
    said.current = lineIdx;
    if (prefs.voice === 'spoken') speak(lines[lineIdx][1]);
  }, [going, pausedAt, lineIdx, lines, prefs.voice]);

  // The fade over the last 2 minutes, and the end.
  useEffect(() => {
    if (!going || pausedAt) return;
    const left = planned - elapsed;
    if (left <= 0) {
      finish('done');
      return;
    }
    if (!muted) setSoundLevel(left < FADE_S ? left / FADE_S : 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, going]);

  // Leaving mid-session finishes it where it got to.
  useEffect(
    () => () => {
      if (idRef.current) {
        const i = idRef.current;
        idRef.current = null;
        setPlayingStill(null);
        stopSound();
        finishStill(i, elapsedRef.current, lockedMs.current / 1000, 'end').catch(() => {});
      }
    },
    [],
  );

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const sid = await startStill({ session: s.id, kind: s.kind, plannedS: planned, voice: prefs.voice, sound: prefs.sound, timerMin, place });
      idRef.current = sid;
      setPlayingStill(sid);
      setId(sid);
      said.current = -1;
      lockedMs.current = 0;
      const t = Date.now();
      setStartedAt(t);
      setTouchedAt(t);
      setNow(t);
      await startSound(prefs.sound);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t start. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const finish = async (how: 'done' | 'end') => {
    const i = idRef.current;
    if (!i) return;
    idRef.current = null;
    setPlayingStill(null);
    await stopSound();
    setBusy(true);
    try {
      if (bgAt.current) lockedMs.current += Date.now() - bgAt.current;
      setResult(await finishStill(i, elapsedRef.current, lockedMs.current / 1000, how));
    } catch {
      setResult({ seconds: Math.round(elapsedRef.current), counted: false, bones: 0, kind: s.kind, session: s.id, calmMinWeek: 0, nightsMonth: 0 });
    } finally {
      setBusy(false);
    }
  };

  const togglePause = () => {
    setTouchedAt(Date.now());
    if (pausedAt) {
      setPausedMs((p) => p + Date.now() - pausedAt);
      setPausedAt(null);
      pauseSound(false);
    } else {
      setPausedAt(Date.now());
      pauseSound(true);
      stopVoice();
    }
  };

  const toggleMute = () => {
    setTouchedAt(Date.now());
    setMuted((m) => {
      setSoundLevel(m ? 1 : 0);
      return !m;
    });
  };

  const back = () => {
    if (going) finish('end');
    else {
      if (id && !result) cancelStill(id);
      onBack();
    }
  };

  // S4: the screen dark, a dim clock and when the sound stops.
  if (dark) {
    const stopsAt = new Date((startedAt ?? now) + pausedMs + planned * 1000);
    return (
      <Pressable style={[styles.root, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]} onPress={() => setTouchedAt(Date.now())}>
        <Text style={styles.darkClock}>{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
        <Text style={styles.darkLine}>Sound stops at {stopsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
        {!CAN_SPEAK && <Text style={styles.darkLine}>Keep Hound open: on this version the sound stops if the phone locks</Text>}
      </Pressable>
    );
  }

  const line = prefs.voice !== 'off' && lineIdx >= 0 ? lines[lineIdx][1] : null;
  // The wind-downs' ring: in 4, out 6.
  const cyc = elapsed % 10;
  const fill = cyc < 4 ? cyc / 4 : 1 - (cyc - 4) / 6;
  const R = 92;
  const C = 2 * Math.PI * R;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Pressable style={{ flex: 1, opacity: idle ? 0.45 : 1 }} onPress={() => setTouchedAt(Date.now())} disabled={!going}>
        <View style={styles.top}>
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <ArrowLeftIcon size={22} color={NIGHT.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{s.kind === 'sleep' ? 'SLEEP' : 'WIND DOWN'}</Text>
            <Text style={styles.title}>{title}</Text>
          </View>
          {!going && <HomeButton />}
        </View>

        {result ? (
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={{ alignItems: 'center', gap: 6, paddingTop: 16 }}>
              <MoonStarsIcon size={40} color={STILL_INDIGO} weight="fill" />
              <Text style={styles.doneTitle}>{result.counted ? (s.kind === 'sleep' ? 'Good morning' : 'Nicely done') : 'That one was short'}</Text>
              <Text style={styles.dim}>
                {result.counted ? `${Math.round(result.seconds / 60)} calm minutes${result.bones > 0 ? ` · +${result.bones} Bones` : ''}` : 'A session counts from 2 minutes.'}
              </Text>
            </View>
            {result.counted && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Stat styles={styles} v={String(Math.round(result.seconds / 60))} l="calm minutes" />
                <Stat styles={styles} v={String(result.calmMinWeek)} l="this week" />
                {s.kind === 'sleep' && <Stat styles={styles} v={String(result.nightsMonth)} l={result.nightsMonth === 1 ? 'night this month' : 'nights this month'} />}
              </View>
            )}
            {result.counted && <Text style={[styles.dim, { textAlign: 'center' }]}>No Move points: lying still isn’t moving. It keeps your Hound streak.</Text>}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.scroll} scrollEnabled={!going}>
            <View style={styles.stage}>
              {s.ring && going && (
                <Svg width={R * 2 + 24} height={R * 2 + 24} style={{ position: 'absolute', top: 0 }}>
                  <Circle cx={R + 12} cy={R + 12} r={R} stroke={NIGHT.faint} strokeWidth={8} fill="none" />
                  <Circle
                    cx={R + 12}
                    cy={R + 12}
                    r={R}
                    stroke={STILL_INDIGO}
                    strokeWidth={8}
                    fill="none"
                    strokeDasharray={`${C * fill} ${C}`}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${R + 12} ${R + 12})`}
                  />
                </Svg>
              )}
              <View style={{ height: R * 2 + 24, alignItems: 'center', justifyContent: 'flex-end' }}>
                <Text style={styles.moon}>☾</Text>
                <StretchHound size={120} mat={NIGHT.card} mood="sleepy" />
              </View>
              {s.ring && going && <Text style={styles.ringWord}>{cyc < 4 ? 'In' : 'Out'}</Text>}
            </View>

            {going ? (
              <View style={{ gap: 12, alignItems: 'center', paddingHorizontal: 12 }}>
                {line ? <Text style={styles.words}>{line}</Text> : <Text style={styles.dim}>{soundOnly ? 'Just the sound. Close your eyes.' : ' '}</Text>}
                <Text style={styles.clock}>
                  {clockMS(elapsed)} · {clockMS(Math.max(0, planned - elapsed))} left{pausedAt ? ' · paused' : ''}
                </Text>
              </View>
            ) : (
              <Setup styles={styles} prefs={prefs} pick={pick} soundOnly={soundOnly} minutes={s.minutes} />
            )}
            {error && <Text style={styles.error}>{error}</Text>}
          </ScrollView>
        )}

        <View style={styles.pinned}>
          {result ? (
            <Button label="Done" variant="primary" block onPress={onBack} />
          ) : !going ? (
            <Button label={busy ? 'Starting…' : `Start · ${Math.round(planned / 60)} min`} variant="primary" block disabled={busy} onPress={start} />
          ) : busy ? (
            <ActivityIndicator color={STILL_INDIGO} />
          ) : (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Pressable style={styles.round} onPress={togglePause} accessibilityRole="button" accessibilityLabel={pausedAt ? 'Resume' : 'Pause'}>
                {pausedAt ? <PlayIcon size={22} color={NIGHT.text} weight="fill" /> : <PauseIcon size={22} color={NIGHT.text} weight="fill" />}
              </Pressable>
              <Pressable style={styles.round} onPress={toggleMute} accessibilityRole="button" accessibilityLabel={muted ? 'Sound on' : 'Sound off'}>
                {muted ? <SpeakerSlashIcon size={22} color={NIGHT.text} /> : <SpeakerHighIcon size={22} color={NIGHT.text} />}
              </Pressable>
              <View style={{ flex: 1 }}>
                <Button label="End" block onPress={() => finish('end')} />
              </View>
            </View>
          )}
        </View>
      </Pressable>
    </SafeAreaView>
  );
}

// S2: the voice, the sound under it, and when the sound stops.
function Setup({
  styles,
  prefs,
  pick,
  soundOnly,
  minutes,
}: {
  styles: ReturnType<typeof makeStyles>;
  prefs: StillPrefs;
  pick: (p: Partial<StillPrefs>) => void;
  soundOnly: boolean;
  minutes: number;
}) {
  const voices: { id: StillVoice; label: string; off?: boolean }[] = [
    { id: 'spoken', label: 'Spoken', off: !CAN_SPEAK },
    { id: 'words', label: 'Words only' },
    { id: 'off', label: 'Off' },
  ];
  return (
    <View style={{ gap: 14 }}>
      {!soundOnly && (
        <Group styles={styles} label="Voice">
          {voices.map((v) => (
            <Chip key={v.id} styles={styles} on={prefs.voice === v.id} off={v.off} label={v.label} onPress={() => pick({ voice: v.id })} />
          ))}
          {!CAN_SPEAK && <Text style={styles.note}>Spoken comes with Hound 1.4.0. The words show on screen.</Text>}
        </Group>
      )}
      <Group styles={styles} label="Sound under it">
        {SOUNDS.map((x) => (
          <Chip key={x.id} styles={styles} on={prefs.sound === x.id} label={x.label} onPress={() => pick({ sound: x.id as StillSound })} />
        ))}
        <Text style={styles.note}>Or your own music: open it, start a playlist, come back. Hound picks Quiet for you.</Text>
      </Group>
      <MusicButtons place="still" label="YOUR MUSIC" border={NIGHT.faint} bg={NIGHT.card} ink={NIGHT.text} onOpen={() => pick({ sound: 'quiet' })} />
      {soundOnly ? (
        <Group styles={styles} label="For">
          {SOUND_ONLY.map((m) => (
            <Chip key={m} styles={styles} on={prefs.soundMin === m} label={`${m} min`} onPress={() => pick({ soundMin: m })} />
          ))}
        </Group>
      ) : (
        <Group styles={styles} label={`Sound stops (the voice is ${minutes} min)`}>
          {TIMERS.map((t) => (
            <Chip key={t.min} styles={styles} on={prefs.timer === t.min} label={t.label} onPress={() => pick({ timer: t.min })} />
          ))}
        </Group>
      )}
      <Text style={styles.note}>
        {CAN_SPEAK ? 'Lock your phone and it plays on. ' : 'Keep Hound open: on this version the sound stops if the phone locks. '}
        The sound fades out over its last 2 minutes. Hound’s timer stops only Hound’s sound: your music app’s own sleep timer stops your music.
      </Text>
    </View>
  );
}

function Group({ styles, label, children }: { styles: ReturnType<typeof makeStyles>; label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Chip({ styles, on, off, label, onPress }: { styles: ReturnType<typeof makeStyles>; on: boolean; off?: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={[styles.chip, on && { borderColor: STILL_INDIGO, backgroundColor: withAlpha(STILL_INDIGO, 0.22) }, off && { opacity: 0.4 }]}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled: off }}
    >
      <Text style={[styles.chipText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Stat({ styles, v, l }: { styles: ReturnType<typeof makeStyles>; v: string; l: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
}

function makeStyles() {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: NIGHT.bg },
    top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
    kicker: { fontSize: 11, letterSpacing: 1.2, color: STILL_INDIGO, fontFamily: font.headingSemibold },
    title: { fontSize: 19, color: NIGHT.text, fontFamily: font.headingSemibold },
    scroll: { paddingHorizontal: 18, paddingBottom: 16, gap: 16 },
    stage: { alignItems: 'center', paddingTop: 8 },
    moon: { position: 'absolute', top: 18, right: 40, fontSize: 30, color: withAlpha('#f5e9b8', 0.85) },
    ringWord: { fontSize: 15, color: STILL_INDIGO, fontFamily: font.headingSemibold, marginTop: 6 },
    words: { fontSize: 21, lineHeight: 30, color: NIGHT.text, textAlign: 'center', fontFamily: font.headingSemibold },
    clock: { fontSize: 13, color: NIGHT.dim, fontVariant: ['tabular-nums'] },
    dim: { fontSize: 14, color: NIGHT.dim, lineHeight: 20 },
    note: { fontSize: 12.5, color: NIGHT.dim, lineHeight: 17, width: '100%' },
    label: { fontSize: 13, color: NIGHT.text, fontFamily: font.headingSemibold },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: NIGHT.faint, backgroundColor: NIGHT.card },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: NIGHT.dim },
    error: { fontSize: 13, color: '#ffb020', textAlign: 'center' },
    doneTitle: { fontSize: 26, fontFamily: font.headingSemibold, color: NIGHT.text },
    stat: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(STILL_INDIGO, 0.35),
      backgroundColor: withAlpha(STILL_INDIGO, 0.1),
    },
    statV: { fontSize: 20, fontFamily: font.headingSemibold, color: STILL_INDIGO },
    statL: { fontSize: 11.5, color: NIGHT.dim, marginTop: 2, textAlign: 'center' },
    round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: NIGHT.card },
    pinned: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
    darkClock: { fontSize: 44, color: 'rgba(255,255,255,0.22)', fontFamily: font.headingSemibold, fontVariant: ['tabular-nums'] },
    darkLine: { fontSize: 13, color: 'rgba(255,255,255,0.2)', marginTop: 8, textAlign: 'center', paddingHorizontal: 30 },
  });
}
