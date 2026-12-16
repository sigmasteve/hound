import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_TYPES, type ChallengeKind } from '../data/sampleData';
import { kindIcon } from '../data/challengeIcons';
import { WHAT_NAMES, whatOf, type PickWhat } from '../create/pickFilters';
import {
  getGameLevelsOverview,
  setGameLevel,
  setGameLevelsConfig,
  type GameLevelsOverview,
} from '../challenges/gameLevels';

// Admin → Overview → Games → Game levels (0421; the Lv5 board of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): Level or Bones, each game's
// level with how many people can start it now, "Set all" for a kind of
// game, and the numbers: people by level, taps on a locked game, levels
// reached that opened games, the push.
export function GameLevelsAdminCard({ onChanged }: { onChanged?: (o: GameLevelsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<GameLevelsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getGameLevelsOverview()
      .then((d) => {
        setData(d);
        setError(null);
        onChanged?.(d);
      })
      .catch((e) =>
        setError(
          e instanceof Error && /admin_game_levels_overview/.test(e.message)
            ? 'Run 0421_game_levels.sql to see these numbers.'
            : e instanceof Error
              ? e.message
              : 'Could not load game levels.',
        ),
      );
  }, [onChanged]);
  useFocusEffect(load);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (k: ChallengeKind) => CHALLENGE_TYPES.find((t) => t.id === k)?.name ?? k;
  const setAll = (what: Exclude<PickWhat, '3d'>, label: string) => {
    if (!data) return;
    const kinds = data.games.filter((g) => whatOf(g.kind) === what).map((g) => g.kind);
    if (kinds.length === 0) return;
    const levels = [0, 2, 4, 5, 7];
    Alert.alert(`All ${label.toLowerCase()} at`, `${kinds.length} games`, [
      ...levels.map((l) => ({ text: `Level ${l}`, onPress: () => void run(() => setGameLevel(kinds, l)) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const off = withAlpha(colors.text, 0.3);
  // Only the games Create offers (the server lists every kind it knows).
  const games = data?.games.filter((g) => CHALLENGE_TYPES.some((t) => t.id === g.kind)) ?? [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Game levels</Text>
      <Text style={styles.note}>
        Who can start each game. Anyone can join any game; admins and test accounts start anything. People active in the
        last 30 days.
      </Text>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Start games by level</Text>
              <Text style={styles.small}>Off: the old Bones gates (Game unlocks)</Text>
            </View>
            <Switch
              value={data.on}
              disabled={busy}
              onValueChange={(v) => void run(() => setGameLevelsConfig({ on: v }))}
              trackColor={{ true: colors.accent, false: off }}
              ios_backgroundColor={off}
              accessibilityLabel="Start games by level"
            />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Push when a level opens games</Text>
              <Text style={styles.small}>In their waking hours, with Move board &amp; Fetch Trail pushes on</Text>
            </View>
            <Switch
              value={data.push}
              disabled={busy}
              onValueChange={(v) => void run(() => setGameLevelsConfig({ push: v }))}
              trackColor={{ true: colors.accent, false: off }}
              ios_backgroundColor={off}
              accessibilityLabel="Push when a level opens games"
            />
          </View>

          <View style={styles.levels}>
            {data.byLevel.map((b) => (
              <View key={b.label} style={styles.levelBox}>
                <Text style={styles.levelN}>{b.n}</Text>
                <Text style={styles.small}>Lv {b.label}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.small}>
            {data.active30d} active · {data.kept} Bones unlocks kept
          </Text>
          <View style={styles.stats}>
            <Stat label="Taps on a locked game, 7 days" value={`${data.lockedTaps7d} by ${data.tappers7d}`} styles={styles} />
            <Stat label="See what’s coming, 7 days" value={String(data.seeComing7d)} styles={styles} />
            <Stat label="Reached a level that opens games" value={String(data.reached7d)} styles={styles} />
            <Stat label="Pushed · opened" value={`${data.pushed7d} · ${data.pushOpened7d}`} styles={styles} />
            <Stat label="Start one from the level-up card" value={String(data.levelupStart7d)} styles={styles} />
            <Stat label="Tried to start one above their level" value={String(data.refused7d)} styles={styles} />
          </View>

          <View style={styles.setAll}>
            <Text style={styles.small}>Set all:</Text>
            {WHAT_NAMES.filter(([w]) => w !== '3d').map(([w, label]) => (
              <Pressable
                key={w}
                onPress={() => setAll(w as Exclude<PickWhat, '3d'>, label)}
                disabled={busy}
                style={styles.chip}
                accessibilityRole="button"
              >
                <Text style={styles.chipText}>{label}</Text>
              </Pressable>
            ))}
          </View>

          <View>
            {games.map((g) => {
              const Icon = kindIcon(g.kind);
              return (
                <View key={g.kind} style={styles.gameRow}>
                  <Icon size={18} color={colors.accentActive} weight="fill" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{nameOf(g.kind)}</Text>
                    <Text style={styles.small}>
                      {g.canStart} of {data.active30d} can start it · {g.made30d} made in 30 days
                      {g.lockedTaps7d > 0 ? ` · ${g.lockedTaps7d} locked taps` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void run(() => setGameLevel([g.kind], Math.max(0, g.level - 1)))}
                    disabled={busy || g.level <= 0}
                    style={styles.step}
                    accessibilityRole="button"
                    accessibilityLabel={`${nameOf(g.kind)}: one level lower`}
                  >
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.lv}>Lv {g.level}</Text>
                  <Pressable
                    onPress={() => void run(() => setGameLevel([g.kind], g.level + 1))}
                    disabled={busy || g.level >= 50}
                    style={styles.step}
                    accessibilityRole="button"
                    accessibilityLabel={`${nameOf(g.kind)}: one level higher`}
                  >
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Card>
  );
}

function Stat({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.statRow}>
      <Text style={[styles.small, { flex: 1 }]}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    error: { fontSize: 13, color: colors.amber },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    levels: { flexDirection: 'row', gap: 6 },
    levelBox: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: withAlpha(colors.accentActive, 0.1),
    },
    levelN: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    stats: { gap: 4 },
    statRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statValue: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    setAll: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: withAlpha(colors.accentActive, 0.12),
    },
    chipText: { fontFamily: font.headingSemibold, fontSize: 12, color: colors.accentActive },
    gameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 7,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.1),
    },
    step: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(colors.accentActive, 0.12),
    },
    stepText: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.accentActive },
    lv: { width: 42, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
  });
}
