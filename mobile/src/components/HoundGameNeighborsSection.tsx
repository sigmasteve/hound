import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Text } from "./Text";
import { Card } from "./Card";
import { Button } from "./Button";
import { useTheme } from "../theme/ThemeContext";
import { font, withAlpha, type Palette } from "../theme/tokens";
import {
  getHoundGameErrands,
  saveHoundGameErrand,
  setHoundGameErrandStatus,
  setHoundGameNeighbor,
  type Errand,
  type ErrandDraft,
  type ErrandKind,
  type ErrandStatus,
  type HoundGameErrands,
  type Material,
} from "../admin/houndGameErrandsApi";

// Admin → Overview → Hound Game → Neighbors (0501): the valley's neighbors
// (a switch each) and their errands, with when each is open, what opens it,
// its reward and who sees it. The game plays whatever hg_errands sends.

const KINDS: { kind: ErrandKind; label: string; hint: string }[] = [
  { kind: "clue", label: "Clue", hint: "Just words" },
  {
    kind: "go",
    label: "Go",
    hint: "A spot id the game knows, like park-stream",
  },
  { kind: "play", label: "Play", hint: "One of the puzzles" },
  { kind: "bring", label: "Bring", hint: "Sticks, stones or shells" },
];
const STATUSES: { status: ErrandStatus; label: string }[] = [
  { status: "on", label: "On" },
  { status: "draft", label: "Draft" },
  { status: "off", label: "Off" },
];
const MATERIALS: Material[] = ["stick", "stone", "shell"];
const GIVES: { key: keyof ErrandDraft["gives"]; label: string; max: number }[] =
  [
    { key: "stick", label: "Sticks", max: 10 },
    { key: "stone", label: "Stones", max: 10 },
    { key: "shell", label: "Shells", max: 10 },
    { key: "scent", label: "Scents", max: 2 },
  ];

const blank = (neighbor: string): ErrandDraft => ({
  id: "",
  neighbor,
  kind: "clue",
  target: null,
  count: null,
  title: "",
  ask: "",
  remind: "",
  thanks: "",
  after: null,
  weekly: false,
  gives: { stick: 0, stone: 0, shell: 0, scent: 0 },
  status: "draft",
  firstDay: null,
  lastDay: null,
  who: "test",
  sort: 0,
});

const giveLine = (g: Errand["gives"]) =>
  GIVES.filter((x) => g[x.key] > 0)
    .map((x) => `${g[x.key]} ${x.label.toLowerCase()}`)
    .join(", ") || "nothing";

export function HoundGameNeighborsSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [d, setD] = useState<HoundGameErrands | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ e: ErrandDraft; isNew: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getHoundGameErrands()
      .then(setD)
      .catch(() => setD(null));
  }, []);
  useFocusEffect(load);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
      load();
    } catch (e) {
      Alert.alert(
        "Couldn’t save",
        e instanceof Error ? e.message : "Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (d === undefined) return null;
  if (!d) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Neighbors</Text>
        <Text style={styles.note}>Not on this server yet (run 0501).</Text>
      </Card>
    );
  }

  const nameOf = (id: string) =>
    d.neighbors.find((n) => n.id === id)?.name ?? id;

  // Keyed by the errand, so opening another one starts a fresh form with
  // its own values (the form's state is only read when it mounts).
  const editor = draft ? (
    <ErrandEditor
      key={draft.isNew ? "new" : `edit:${draft.e.id}`}
      draft={draft.e}
      isNew={draft.isNew}
      neighbors={d.neighbors.map((n) => ({ id: n.id, name: n.name }))}
      puzzles={d.puzzles}
      errandIds={d.errands.map((e) => e.id)}
      busy={busy}
      onCancel={() => setDraft(null)}
      onSave={(e) =>
        void run(async () => {
          // Never write a form onto another errand than the one opened.
          if (!draft.isNew && e.id !== draft.e.id) {
            throw new Error("This form is for another errand. Open it again.");
          }
          await saveHoundGameErrand(e);
          setDraft(null);
        })
      }
      onStatus={(id, s) =>
        void run(async () => {
          await setHoundGameErrandStatus(id, s);
          setDraft(null);
        })
      }
      nameOf={nameOf}
    />
  ) : null;

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Neighbors</Text>
      <Text style={styles.note}>
        Errands from the valley’s neighbors. One at a time a neighbor, one new a
        day in the whole valley; finishing one adds {d.errandPts} Valley points.
        Rewards are given in the game, never Paw Coins or Bones. Counts leave
        out test accounts.
      </Text>
      <View style={styles.stat}>
        <Text style={styles.statK}>Took an errand this week · finished</Text>
        <Text style={styles.statV}>
          {d.people7d} people · {d.done7d}
        </Text>
      </View>

      {d.neighbors.map((n) => (
        <View key={n.id} style={styles.row}>
          <Text style={[styles.level, { flex: 1 }]}>{n.name}</Text>
          <Switch
            value={n.enabled}
            disabled={busy}
            onValueChange={(on) =>
              void run(() => setHoundGameNeighbor(n.id, on))
            }
            trackColor={{
              false: withAlpha(colors.text, 0.3),
              true: colors.accent,
            }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
            accessibilityLabel={`${n.name} in the game`}
          />
        </View>
      ))}

      {d.neighbors.map((n) => {
        const rows = d.errands.filter((e) => e.neighbor === n.id);
        return (
          <View key={n.id} style={{ gap: 6, marginTop: 4 }}>
            <Text style={styles.statK}>{n.name}’s errands</Text>
            {!rows.length && <Text style={styles.note}>None yet.</Text>}
            {rows.map((e) => (
              <React.Fragment key={e.id}>
                <View
                  style={[
                    styles.errand,
                    (e.status === "off" || !n.enabled) && { opacity: 0.5 },
                  ]}
                >
                  <View style={styles.row}>
                    <Text style={[styles.level, { flex: 1 }]} numberOfLines={1}>
                      {e.title}
                    </Text>
                    <Text
                      style={[
                        styles.pill,
                        e.status === "on" && { color: colors.accent },
                      ]}
                    >
                      {e.status}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setDraft(
                          draft && !draft.isNew && draft.e.id === e.id
                            ? null
                            : { e, isNew: false },
                        )
                      }
                      accessibilityRole="button"
                      hitSlop={8}
                    >
                      <Text style={styles.edit}>
                        {draft && !draft.isNew && draft.e.id === e.id
                          ? "Close"
                          : "Edit"}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.note}>
                    {e.kind}
                    {e.kind === "bring"
                      ? ` ${e.count} ${e.target}s`
                      : e.target
                        ? ` · ${e.target}`
                        : ""}
                    {e.after ? ` · after ${e.after}` : ""}
                    {e.weekly ? " · weekly" : ""}
                    {e.who === "test" ? " · test accounts" : ""}
                    {e.firstDay || e.lastDay
                      ? ` · ${e.firstDay ?? "…"} to ${e.lastDay ?? "…"}`
                      : ""}
                  </Text>
                  <Text style={styles.note}>
                    Gives {giveLine(e.gives)} · asked {e.asked} · finished{" "}
                    {e.done} · {e.people} people (7 days {e.asked7d} ·{" "}
                    {e.done7d})
                  </Text>
                </View>
                {draft && !draft.isNew && draft.e.id === e.id && editor}
              </React.Fragment>
            ))}
          </View>
        );
      })}

      {draft?.isNew ? (
        editor
      ) : (
        <Button
          label="New errand"
          small
          disabled={busy || !d.neighbors.length}
          onPress={() =>
            setDraft({ e: blank(d.neighbors[0]?.id ?? ""), isNew: true })
          }
        />
      )}
    </Card>
  );
}

function ErrandEditor({
  draft,
  isNew,
  neighbors,
  puzzles,
  errandIds,
  busy,
  onCancel,
  onSave,
  onStatus,
  nameOf,
}: {
  draft: ErrandDraft;
  isNew: boolean;
  neighbors: { id: string; name: string }[];
  puzzles: string[];
  errandIds: string[];
  busy: boolean;
  onCancel: () => void;
  onSave: (e: ErrandDraft) => void;
  onStatus: (id: string, s: ErrandStatus) => void;
  nameOf: (id: string) => string;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [e, setE] = useState<ErrandDraft>(draft);
  const set = (p: Partial<ErrandDraft>) => setE((x) => ({ ...x, ...p }));

  const chip = (
    key: string,
    label: string,
    on: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        styles.kindChip,
        on && { backgroundColor: colors.accent, borderColor: colors.accent },
      ]}
    >
      <Text style={[styles.kindChipText, on && { color: "#fff" }]}>
        {label}
      </Text>
    </Pressable>
  );
  const field = (
    label: string,
    value: string,
    onChange: (t: string) => void,
    max: number,
    opts: { multi?: boolean; ph?: string } = {},
  ) => (
    <View style={{ gap: 3 }}>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>{label}</Text>
        <Text style={[styles.note, value.length > max && { color: "#d33" }]}>
          {value.length}/{max}
        </Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={opts.ph}
        placeholderTextColor={withAlpha(colors.text, 0.4)}
        multiline={opts.multi}
        autoCapitalize={opts.multi || label === "Title" ? "sentences" : "none"}
        autoCorrect={!!opts.multi}
        style={[
          styles.input,
          { width: "100%", textAlign: "left" },
          opts.multi && { minHeight: 56 },
        ]}
        accessibilityLabel={label}
      />
    </View>
  );
  const kind = KINDS.find((k) => k.kind === e.kind)!;
  const opensWith = [...errandIds.filter((id) => id !== e.id), ...puzzles];

  return (
    <View style={[styles.errand, { gap: 8 }]}>
      <Text style={text.h4}>
        {isNew ? "New errand" : `Edit ${e.title || draft.title}`}
      </Text>
      {isNew ? (
        field(
          "Id (the game’s own, like tansy-stream)",
          e.id,
          (t) => set({ id: t.toLowerCase().trim() }),
          40,
        )
      ) : (
        <Text style={styles.note}>Id {e.id}</Text>
      )}
      <Text style={styles.statK}>Neighbor</Text>
      <View style={styles.wrap}>
        {neighbors.map((n) =>
          chip(n.id, n.name, e.neighbor === n.id, () =>
            set({ neighbor: n.id }),
          ),
        )}
      </View>
      <Text style={styles.statK}>Kind · {kind.hint}</Text>
      <View style={styles.wrap}>
        {KINDS.map((k) =>
          chip(k.kind, k.label, e.kind === k.kind, () =>
            set({
              kind: k.kind,
              target:
                k.kind === "clue"
                  ? null
                  : k.kind === "bring"
                    ? "stick"
                    : k.kind === "play"
                      ? (puzzles[0] ?? null)
                      : e.kind === "go"
                        ? e.target
                        : null,
              count: k.kind === "bring" ? (e.count ?? 3) : null,
            }),
          ),
        )}
      </View>
      {e.kind === "go" &&
        field(
          "Spot id",
          e.target ?? "",
          (t) => set({ target: t.toLowerCase().trim() }),
          40,
          { ph: "park-stream" },
        )}
      {e.kind === "play" && (
        <View style={styles.wrap}>
          {puzzles.map((p) =>
            chip(p, p, e.target === p, () => set({ target: p })),
          )}
        </View>
      )}
      {e.kind === "bring" && (
        <View style={styles.row}>
          <View style={[styles.wrap, { flex: 1 }]}>
            {MATERIALS.map((m) =>
              chip(m, `${m}s`, e.target === m, () => set({ target: m })),
            )}
          </View>
          <TextInput
            value={e.count == null ? "" : String(e.count)}
            onChangeText={(t) =>
              set({ count: t === "" ? null : Number(t.replace(/[^0-9]/g, "")) })
            }
            keyboardType="numeric"
            style={[styles.input, { width: 60 }]}
            accessibilityLabel="How many"
          />
        </View>
      )}
      {field("Title", e.title, (t) => set({ title: t }), 24)}
      {field("Ask (what they say)", e.ask, (t) => set({ ask: t }), 160, {
        multi: true,
      })}
      {field("Reminder", e.remind, (t) => set({ remind: t }), 160, {
        multi: true,
      })}
      {field("Thanks", e.thanks, (t) => set({ thanks: t }), 160, {
        multi: true,
      })}

      <Text style={styles.statK}>
        Opens after (a puzzle won or an errand finished)
      </Text>
      <View style={styles.wrap}>
        {chip("none", "Right away", !e.after, () => set({ after: null }))}
        {opensWith.map((id) =>
          chip(
            id,
            errandIds.includes(id) ? id : `puzzle ${id}`,
            e.after === id,
            () => set({ after: id }),
          ),
        )}
      </View>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>
          Weekly (open again 7 days after it’s finished)
        </Text>
        <Switch
          value={e.weekly}
          onValueChange={(on) => set({ weekly: on })}
          trackColor={{
            false: withAlpha(colors.text, 0.3),
            true: colors.accent,
          }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      <Text style={styles.statK}>
        Open from · to (the player’s own day, YYYY-MM-DD; blank: no limit)
      </Text>
      <View style={styles.row}>
        <TextInput
          value={e.firstDay ?? ""}
          onChangeText={(t) => set({ firstDay: t.trim() || null })}
          placeholder="from"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          style={[styles.input, { flex: 1, textAlign: "left" }]}
          accessibilityLabel="First day"
        />
        <TextInput
          value={e.lastDay ?? ""}
          onChangeText={(t) => set({ lastDay: t.trim() || null })}
          placeholder="to"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          style={[styles.input, { flex: 1, textAlign: "left" }]}
          accessibilityLabel="Last day"
        />
      </View>
      <Text style={styles.statK}>
        Reward (at most 10 of a material, 2 scents)
      </Text>
      <View style={[styles.wrap, { gap: 8 }]}>
        {GIVES.map((g) => (
          <View key={g.key} style={styles.row}>
            <Text style={styles.note}>{g.label}</Text>
            <TextInput
              value={String(e.gives[g.key])}
              onChangeText={(t) =>
                set({
                  gives: {
                    ...e.gives,
                    [g.key]: Math.min(
                      g.max,
                      Number(t.replace(/[^0-9]/g, "")) || 0,
                    ),
                  },
                })
              }
              keyboardType="numeric"
              style={[styles.input, { width: 44 }]}
              accessibilityLabel={g.label}
            />
          </View>
        ))}
      </View>
      <Text style={styles.statK}>Who sees it</Text>
      <View style={styles.wrap}>
        {chip("test", "Test accounts", e.who === "test", () =>
          set({ who: "test" }),
        )}
        {chip("everyone", "Everyone", e.who === "everyone", () =>
          set({ who: "everyone" }),
        )}
      </View>
      <Text style={styles.statK}>
        Status (a draft shows only to test accounts and admins)
      </Text>
      <View style={styles.wrap}>
        {STATUSES.map((s) =>
          chip(s.status, s.label, e.status === s.status, () =>
            set({ status: s.status }),
          ),
        )}
      </View>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>
          Order within {nameOf(e.neighbor)}’s
        </Text>
        <TextInput
          value={String(e.sort)}
          onChangeText={(t) =>
            set({ sort: Number(t.replace(/[^0-9]/g, "")) || 0 })
          }
          keyboardType="numeric"
          style={[styles.input, { width: 60 }]}
          accessibilityLabel="Order"
        />
      </View>
      <View style={[styles.row, { justifyContent: "flex-end" }]}>
        <Button label="Cancel" small onPress={onCancel} disabled={busy} />
        {!isNew && draft.status !== "off" && (
          <Button
            label="Turn off"
            small
            onPress={() => onStatus(e.id, "off")}
            disabled={busy}
          />
        )}
        <Button
          label={busy ? "Saving…" : "Save"}
          small
          variant="primary"
          disabled={busy || !e.id || !e.title.trim() || !e.ask.trim()}
          onPress={() => onSave(e)}
        />
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    level: {
      fontSize: 14,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    edit: {
      fontSize: 13,
      fontFamily: font.headingSemibold,
      color: colors.accent,
    },
    pill: {
      fontSize: 12,
      fontFamily: font.headingSemibold,
      color: withAlpha(colors.text, 0.6),
    },
    stat: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    statV: {
      fontSize: 13,
      fontFamily: font.headingSemibold,
      color: colors.text,
      flexShrink: 1,
      textAlign: "right",
    },
    errand: {
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.12),
      borderRadius: 10,
      padding: 10,
      gap: 3,
    },
    kindChip: {
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    kindChipText: {
      fontSize: 12.5,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    input: {
      width: 90,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
      textAlign: "right",
    },
  });
}
