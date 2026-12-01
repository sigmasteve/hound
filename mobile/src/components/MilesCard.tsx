import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon, CheckCircleIcon, PencilSimpleIcon, TargetIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { AddMilesSheet } from './AddMilesSheet';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import type { BoardEntry } from '../challenges/board';
import type { Challenge } from '../challenges/types';
import { getHandMiles, MILES_ACTIVITIES, milesText, type HandMilesEntry, type HandMilesState } from '../challenges/handMilesApi';

// A miles challenge's own card (0304), on its page:
// - With a goal for each person ("100 miles each"): everyone's bar to the
//   goal, who's reached it, and how many have.
// - With miles by hand on: "Add miles" pinned to the page (Steve's rule:
//   every action seen without scrolling), the sheet, and your entries:
//   tap one to change its miles, day or activity, or delete it. Hand miles
//   are marked ✎ on the bars.

function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function MilesCard({
  challenge,
  board,
  userId,
  onChanged,
}: {
  challenge: Challenge;
  board: BoardEntry[];
  userId: string | undefined;
  // After hand miles change, so the page reads the board again.
  onChanged: () => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [state, setState] = useState<HandMilesState | null>(null);
  const [open, setOpen] = useState(false);
  // The entry being changed, or null when adding.
  const [editing, setEditing] = useState<HandMilesEntry | null>(null);
  const joined = !!userId && board.some((r) => r.userId === userId);
  const perPerson = !!challenge.distancePerPerson;
  const goal = challenge.distanceGoalMi ?? 0;

  const load = useCallback(() => {
    if (!joined) return;
    getHandMiles(challenge.id)
      .then(setState)
      .catch(() => setState(null));
  }, [challenge.id, joined]);
  useEffect(load, [load]);

  const canAdd = !!state && state.cap != null && !state.reason;
  const addNew = () => {
    setEditing(null);
    setOpen(true);
  };
  usePinnedAction(canAdd ? { label: 'Add miles', onPress: addNew } : null);

  const changed = (s: HandMilesState) => {
    setState(s);
    onChanged();
  };

  const people = board.filter((r) => !r.isBot);
  const reached = perPerson && goal > 0 ? people.filter((r) => r.totalDistanceMi >= goal).length : 0;
  const sorted = [...people].sort((a, b) => b.totalDistanceMi - a.totalDistanceMi);
  const mine = state?.entries ?? [];

  if (!perPerson && !canAdd && mine.length === 0) return null;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {perPerson && goal > 0 && (
        <>
          <View style={styles.head}>
            <TargetIcon size={16} color={colors.accent} />
            <Text style={[text.h4, { flex: 1 }]}>{milesText(goal)} miles each</Text>
            <Text style={styles.headNote}>
              {reached} of {people.length} there
            </Text>
          </View>
          <View style={{ gap: 10 }}>
            {sorted.map((r) => {
              const pct = Math.min(1, r.totalDistanceMi / goal);
              const done = r.totalDistanceMi >= goal;
              const hand = state?.byUser[r.userId] ?? 0;
              const isMe = r.userId === userId;
              return (
                <View key={r.userId} style={styles.person}>
                  <Avatar initials={r.initials} tint={isMe ? TINT_A : TINT_N} size={28} fontSize={11} frameId={r.frameId} backgroundId={r.backgroundId} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.personTop}>
                      <Text style={[styles.name, isMe && { color: colors.accentActive }]} numberOfLines={1}>
                        {isMe ? 'You' : r.name}
                      </Text>
                      {done && <CheckCircleIcon size={15} color={colors.green} weight="fill" />}
                      <Text style={styles.miles}>
                        {milesText(Math.floor(r.totalDistanceMi * 10) / 10)}
                        <Text style={styles.of}> / {milesText(goal)} mi</Text>
                      </Text>
                    </View>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: done ? colors.green : colors.accent }]} />
                    </View>
                    {hand > 0 && <Text style={styles.hand}>✎ {milesText(hand)} mi added by hand</Text>}
                  </View>
                </View>
              );
            })}
          </View>
          <Text style={styles.note}>Everyone has their own {milesText(goal)} miles to cover. The board ranks the most miles.</Text>
        </>
      )}

      {(canAdd || mine.length > 0) && (
        <View style={{ gap: 8 }}>
          <View style={styles.head}>
            <PencilSimpleIcon size={16} color={colors.accent} />
            <Text style={[text.h4, { flex: 1 }]}>Your miles by hand</Text>
            {state?.cap != null && <Text style={styles.headNote}>up to {milesText(state.cap)} a day</Text>}
          </View>
          {mine.length === 0 ? (
            <Text style={styles.note}>
              Your phone&rsquo;s miles count on their own. Add the ones it missed: a walk without your phone, a treadmill. Missed a few days? Add them back to the start.
            </Text>
          ) : (
            mine.slice(0, 10).map((e) => (
              <Pressable
                key={e.id}
                disabled={!e.canEdit}
                onPress={() => {
                  setEditing(e);
                  setOpen(true);
                }}
                style={styles.entry}
                accessibilityRole="button"
                accessibilityLabel={`${dayLabel(e.day)}, ${e.activity}, ${milesText(e.miles)} miles${e.canEdit ? '. Change it' : ''}`}
              >
                <Text style={styles.entryDay}>{dayLabel(e.day)}</Text>
                <Text style={styles.entryText}>
                  {MILES_ACTIVITIES.find((a) => a.id === e.activity)?.label} · <Text style={styles.entryMiles}>{milesText(e.miles)} mi</Text>
                </Text>
                {e.canEdit && <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />}
              </Pressable>
            ))
          )}
          {mine.length > 0 && canAdd && <Text style={styles.note}>Tap one to change it or delete it.</Text>}
          {canAdd && (
            <Pressable onPress={addNew} style={styles.add} accessibilityRole="button">
              <Text style={styles.addText}>Add miles</Text>
            </Pressable>
          )}
        </View>
      )}
      {state && canAdd && (
        <AddMilesSheet visible={open} challengeId={challenge.id} state={state} editing={editing} onClose={() => setOpen(false)} onChanged={changed} />
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    personTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { flex: 1, fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    miles: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    of: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.1) },
    fill: { height: '100%', borderRadius: 4 },
    hand: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    entry: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    entryDay: { width: 92, fontSize: 13, color: withAlpha(colors.text, 0.65) },
    entryText: { flex: 1, fontSize: 14, color: colors.text },
    entryMiles: { fontFamily: font.headingSemibold },
    add: { marginTop: 4, alignItems: 'center', paddingVertical: 11, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.14), borderWidth: 1, borderColor: colors.green },
    addText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
  });
}
