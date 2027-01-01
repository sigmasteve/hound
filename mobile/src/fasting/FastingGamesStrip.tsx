import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { FlagCheckeredIcon } from "phosphor-react-native";
import { Text } from "../components/Text";
import { useTheme } from "../theme/ThemeContext";
import { font, withAlpha, type Palette } from "../theme/tokens";
import { GAME_INFO, SLOT_NAME, type GameSlot } from "./fastingGames";
import {
  getFastingGames,
  type FastingGamesState,
  type GameSlotState,
} from "./fastingApi";
import { slotColor } from "./FastingGameScreen";
import { StageIcon } from "./FastingParts";

// The orange Hound uses for what to act on (as Up next's).
const ORANGE = "#f08a24";

// The fast's games (0269) as one card (Steve, Jan 2027, FP1-5 on the design
// canvas: the big "X is open" card plus a row of Play buttons took half the
// page): a tile a phase, tapped to play, your Fast Points and the boards in
// its header. Once the fast has ended, an orange line says how many are left
// and when they close (12 hours after it), since that's when they get missed.
// Between fasts (and before a first one) it shows the tiles locked at the
// plan's hours, as a picture of what's coming, so the boards are always a tap
// away. Nothing shows before 0269 is run, or with Admin's games off.
export function FastingGamesStrip({
  refreshKey,
  onPlay,
  onOpenBoard,
  preview,
}: {
  // Changes when the fast does (started, ended), to reload.
  refreshKey: string;
  onPlay: (fastId: string, slot: GameSlot) => void;
  onOpenBoard: () => void;
  // No fast yet: the slots a fast on this goal would open, all locked.
  preview?: { goal: number };
}) {
  const { colors, mode } = useTheme();
  const ink = mode === "light" ? "#a8560c" : "#f5a54a";
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [state, setState] = useState<FastingGamesState | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => {
    getFastingGames()
      .then(setState)
      .catch(() => {});
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(() => setNow(Date.now()), 30000);
      return () => clearInterval(t);
    }, [load]),
  );
  useEffect(load, [refreshKey, load]);

  if (!state || !state.on) return null;
  const f = state.fast;
  const header = (
    <View style={styles.rowBetween}>
      <Text style={styles.title}>Fasting games</Text>
      {f || state.points > 0 ? (
        <Pressable
          onPress={onOpenBoard}
          hitSlop={8}
          style={styles.points}
          accessibilityRole="button"
          accessibilityLabel={`Fast Points ${state.points}. Open the boards`}
        >
          <Text style={styles.small} numberOfLines={1}>
            {state.points.toLocaleString()} pts ·{" "}
          </Text>
          <Text style={styles.link}>Boards ›</Text>
        </Pressable>
      ) : (
        <Text style={styles.small}>open as you fast</Text>
      )}
    </View>
  );

  if (!f || state.slots.length === 0) {
    if (!preview) return null;
    const slots = previewSlots(preview.goal);
    return (
      <View style={styles.card}>
        {header}
        <View style={styles.tiles}>
          {slots.map((s) => (
            <View
              key={s.slot}
              style={styles.tile}
              accessible
              accessibilityLabel={`${SLOT_NAME[s.slot]}: opens at ${s.at} hours`}
            >
              <View style={[styles.icon, { backgroundColor: withAlpha(colors.text, 0.16) }]}>
                <SlotIcon slot={s.slot} color="#fff" />
              </View>
              <Text style={styles.value}>{s.at} h</Text>
              <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {shortName(s.slot)}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  const endedAt = f.endedAt ? new Date(f.endedAt).getTime() : null;
  const hours = ((endedAt ?? now) - new Date(f.startedAt).getTime()) / 3600000;
  const status = (s: GameSlotState) =>
    s.status === "locked" && hours >= s.at ? "open" : s.status;
  const openN = state.slots.filter((s) => status(s) === "open").length;
  const closes = endedAt ? new Date(endedAt + 12 * 3600000) : null;
  const urgent = !!closes && openN > 0;

  return (
    <View
      style={[
        styles.card,
        urgent && {
          borderColor: withAlpha(ORANGE, 0.55),
        },
      ]}
    >
      {header}
      {urgent && closes && (
        <View
          style={[
            styles.note,
            { backgroundColor: withAlpha(ORANGE, 0.13) },
          ]}
        >
          <Text style={[styles.noteText, { color: ink }]}>
            {openN} to play · {openN === 1 ? "closes" : "close"} at{" "}
            {closes.toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })}
          </Text>
        </View>
      )}
      <View style={styles.tiles}>
        {state.slots.map((s) => {
          const st = status(s);
          const col = slotColor(s.slot, colors.green);
          const lit = st === "open" || st === "played";
          return (
            <Pressable
              key={s.slot}
              disabled={st !== "open"}
              onPress={() => onPlay(f.id, s.slot)}
              style={[styles.tile, st === "open" && { borderColor: col }]}
              accessibilityRole="button"
              accessibilityLabel={`${SLOT_NAME[s.slot]}, ${GAME_INFO[s.game].name}: ${st === "played" ? `scored ${s.score}` : st === "open" ? "open, play it" : st === "left" ? "closed, 0" : `opens at ${s.at} hours`}`}
            >
              {st === "open" && (
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: ORANGE, borderColor: colors.surface },
                  ]}
                />
              )}
              <View
                style={[
                  styles.icon,
                  { backgroundColor: lit ? col : withAlpha(colors.text, 0.16) },
                ]}
              >
                <SlotIcon slot={s.slot} color="#fff" />
              </View>
              <Text
                style={[styles.value, st === "open" && { color: col }]}
                numberOfLines={1}
              >
                {st === "played"
                  ? s.score
                  : st === "left"
                    ? "0"
                    : st === "open"
                      ? "Play"
                      : `${s.at} h`}
              </Text>
              <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {st === "open" ? GAME_INFO[s.game].name : shortName(s.slot)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// The slots a fast on this goal opens, the server's hours (0269): settling
// 4 h, fat burning 12, ketosis 16, each only if it's before or at the goal.
function previewSlots(goal: number): { slot: GameSlot; at: number }[] {
  const out: { slot: GameSlot; at: number }[] = [];
  if (4 <= goal) out.push({ slot: "settling", at: 4 });
  if (12 <= goal) out.push({ slot: "fatburn", at: 12 });
  if (16 <= goal) out.push({ slot: "ketosis", at: 16 });
  out.push({ slot: "goal", at: goal });
  return out;
}

function shortName(slot: GameSlot): string {
  return slot === "fatburn" ? "Fat burn" : SLOT_NAME[slot];
}

function SlotIcon({ slot, color }: { slot: GameSlot; color: string }) {
  return slot === "goal" ? (
    <FlagCheckeredIcon size={16} color={color} weight="fill" />
  ) : (
    <StageIcon stageKey={slot} size={16} color={color} />
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: {
      borderRadius: 16,
      backgroundColor: colors.surface,
      padding: 12,
      gap: 8,
      borderWidth: 1.5,
      borderColor: "transparent",
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    points: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
    title: {
      fontSize: 15,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    small: {
      fontSize: 12.5,
      color: withAlpha(colors.text, 0.62),
    },
    link: {
      fontSize: 13,
      fontFamily: font.headingSemibold,
      color: colors.accentActive,
    },
    note: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
    noteText: { fontSize: 12.5, fontFamily: font.headingSemibold },
    tiles: { flexDirection: "row", gap: 6 },
    tile: {
      flex: 1,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: withAlpha(colors.text, 0.08),
      paddingVertical: 8,
      paddingHorizontal: 2,
      alignItems: "center",
      gap: 3,
    },
    icon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    dot: {
      position: "absolute",
      top: -4,
      right: -4,
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 2,
    },
    value: {
      fontSize: 14,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    label: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
  });
}
