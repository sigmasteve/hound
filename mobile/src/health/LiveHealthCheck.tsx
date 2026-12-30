import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import { CheckIcon, MinusIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { HealthProvider } from './types';
import { applyFix, noteLiveFix, runLiveCheck, whenText, type CheckResult, type CheckRow, type Fix, type Place, type Tone } from './liveCheck';
import { syncAllChallenges } from '../challenges/appSync';
import { walksOnlyChallenge, noteWalks } from '../walks/walksMissing';
import { WalkHelpSheet, type WalkHelpMode } from '../walks/WalkHelpSheet';

// The live check's card (HC1-HC6 on the design canvas): what Apple Health or
// Health Connect actually handed over, line by line, each problem with its
// one fix, and Check again. On Health data it runs every time the screen
// opens (at most once a minute); on the welcome page right after Connect.

const RED = '#e0685f';

const FIX_LABEL: Record<Fix, string> = {
  allow: Platform.OS === 'android' ? 'Allow in Health Connect' : 'Allow Apple Health',
  open_health: 'Open Health',
  open_hc: 'Open Health Connect',
  get_hc: 'Get Health Connect',
  ask_workouts: 'Ask Apple Health again',
  background: 'Allow with Hound closed',
  log: 'Log a workout',
  walk_watch: 'I start a workout',
  walk_phone: 'I just walk',
};

export function LiveHealthCheck({
  health,
  place,
  runKey,
  onResult,
  onLog,
  hideFixes,
  forceRerun,
}: {
  health: HealthProvider;
  place: Place;
  // Change it to run the check again (the screen came back into focus).
  runKey?: number;
  onResult?: (r: CheckResult) => void;
  onLog?: () => void;
  // The welcome page draws its own buttons, and its Check again changes
  // runKey with forceRerun (past the once-a-minute limit).
  hideFixes?: boolean;
  forceRerun?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  // NW6: the walks-only challenge you're in, named on the workouts line.
  const walksOnly = useRef<Promise<string | null> | null>(null);
  const [walkSheet, setWalkSheet] = useState<WalkHelpMode | null>(null);
  const backFromHealth = useRef(false);

  const run = useCallback(
    async (force: boolean) => {
      setBusy(true);
      if (place === 'health_data' && !walksOnly.current) walksOnly.current = walksOnlyChallenge().then((c) => c?.name ?? null).catch(() => null);
      const name = walksOnly.current ? await walksOnly.current : null;
      if (backFromHealth.current) {
        backFromHealth.current = false;
        await syncAllChallenges(health, { force: true }).catch(() => {});
      }
      const r = await runLiveCheck(health, place, { force, walksOnly: name });
      setBusy(false);
      setFailed(!r);
      if (!r) return;
      setResult(r);
      onResultRef.current?.(r);
      // The phone has steps Hound doesn't: send them, then look again.
      if (r.behind) {
        await syncAllChallenges(health, { force: true }).catch(() => {});
        const again = await runLiveCheck(health, place, { force: true, walksOnly: name });
        if (again) {
          setResult(again);
          onResultRef.current?.(again);
        }
      }
    },
    [health, place],
  );

  useEffect(() => {
    void run(!!forceRerun && (runKey ?? 0) > 0);
    // forceRerun is fixed for a screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, runKey]);

  // Back from Health, Health Connect or Settings after a fix: look again.
  useEffect(() => {
    let prev = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (prev.match(/inactive|background/) && next === 'active') void run(true);
      prev = next;
    });
    return () => sub.remove();
  }, [run]);

  const fix = useCallback(
    async (f: Fix) => {
      if (f === 'walk_watch' || f === 'walk_phone') {
        noteLiveFix(f);
        noteWalks('health_data', f === 'walk_watch' ? 'watch' : 'phone');
        setWalkSheet(f === 'walk_watch' ? 'watch' : 'phone');
        return;
      }
      if (f === 'log') {
        noteLiveFix(f);
        onLog?.();
        return;
      }
      if (await applyFix(health, f)) void run(true);
    },
    [health, onLog, run],
  );

  const tone = result?.tone ?? 'ok';
  const edge = tone === 'bad' ? RED : tone === 'warn' ? colors.amber : colors.green;
  const fixes = [...new Set((result?.rows ?? []).flatMap((r) => r.fixes ?? []))].filter((f) => f !== 'log' || onLog);

  return (
    <Card style={[styles.card, { borderColor: withAlpha(edge, result ? 0.5 : 0.15) }]} elevated={false}>
      <View style={styles.head}>
        <Text style={styles.title}>{busy && !result ? `Checking ${health.platformLabel}…` : 'Live check'}</Text>
        {busy ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : result ? (
          <Text style={styles.when}>Checked {whenText(result.at)}</Text>
        ) : null}
      </View>
      {failed && !result && <Text style={styles.detail}>Couldn’t check just now. Try again in a moment.</Text>}
      {result?.rows.map((r, i) => <Row key={r.key} row={r} last={i === result.rows.length - 1} styles={styles} colors={colors} />)}
      {!hideFixes && (
        <View style={styles.buttons}>
          {fixes.map((f, i) => (
            <Button key={f} label={FIX_LABEL[f]} small variant={i === 0 ? 'primary' : 'secondary'} onPress={() => void fix(f)} />
          ))}
          <Button label={busy ? 'Checking…' : 'Check again'} small variant="secondary" disabled={busy} onPress={() => void run(true)} />
        </View>
      )}
      <WalkHelpSheet
        mode={walkSheet}
        onClose={() => setWalkSheet(null)}
        onOpenedHealth={() => {
          backFromHealth.current = true;
        }}
      />
    </Card>
  );
}

export { FIX_LABEL };

function Row({ row, last, styles, colors }: { row: CheckRow; last: boolean; styles: Styles; colors: Palette }) {
  const bg = dotColor(row.tone, colors);
  const ink = colors.bg;
  return (
    <View style={[styles.row, !last && styles.rowLine]}>
      <View style={[styles.dot, { backgroundColor: bg }]}>
        {row.tone === 'ok' ? (
          <CheckIcon size={13} color={ink} weight="bold" />
        ) : row.tone === 'bad' ? (
          <XIcon size={12} color={ink} weight="bold" />
        ) : row.tone === 'warn' ? (
          <Text style={[styles.bang, { color: ink }]}>!</Text>
        ) : (
          <MinusIcon size={12} color={ink} weight="bold" />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{row.title}</Text>
        <Text style={styles.detail}>{row.detail}</Text>
        {row.src ? <Text style={styles.src}>{row.src}</Text> : null}
      </View>
    </View>
  );
}

function dotColor(t: Tone, colors: Palette): string {
  return t === 'ok' ? colors.green : t === 'warn' ? colors.amber : t === 'bad' ? RED : withAlpha(colors.text, 0.35);
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { alignSelf: 'stretch', borderWidth: 1, gap: 2 },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 2 },
    title: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    when: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    row: { flexDirection: 'row', gap: 10, paddingVertical: 9 },
    rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    bang: { fontFamily: font.headingSemibold, fontSize: 13, lineHeight: 16 },
    rowTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    detail: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.75), marginTop: 1 },
    src: { fontSize: 11.5, lineHeight: 16, color: withAlpha(colors.text, 0.55), marginTop: 2 },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  });
}
