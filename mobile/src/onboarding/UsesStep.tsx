import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CheckSquareIcon, ClockCountdownIcon, DropIcon, FlagCheckeredIcon, FootprintsIcon, SquareIcon, UsersThreeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, withAlpha, type Palette } from '../theme/tokens';

// The wizard's "What will you use Hound for?" page: one checkbox per part
// of Hound, each saying what it sets up. Five since Dec 2026 (Steve: "I want a
// 5 choice list ... Strength can be added with Steps & workouts. The
// days-a-week, can be asked much later"; "The onboarding wizard must get users
// to Today as FAST as possible"): Steps & workouts stands for the four it
// replaced (steps, workouts, activities, strength; `STEPS_GROUP`, saved
// together so Your day's Move ring and Discover read them as before), and
// Train for a race is new (0404: a small card on Today until a plan is set).
// Breathless minutes left the list: Goals → Count breathless minutes.

import type { HoundUse } from './welcomeApi';

export type UseId = Extract<HoundUse, 'steps' | 'fasting' | 'race' | 'water' | 'friends'>;

export const USE_CHOICES: { id: UseId; name: string; detail: string; sets: string }[] = [
  { id: 'steps', name: 'Steps & workouts', detail: 'Steps, rides, the gym, strength and classes, from your watch or logged', sets: 'Step goal and Move points on Today' },
  { id: 'fasting', name: 'Intermittent fasting', detail: 'A live clock, stages and streaks', sets: 'Fasting on Today' },
  { id: 'race', name: 'Train for a race', detail: 'A 5K to a marathon: a plan of weeks from where you are', sets: 'Pick your race from Today' },
  { id: 'water', name: 'Water', detail: 'A glass at a time toward a daily goal', sets: 'Water goal' },
  { id: 'friends', name: 'Games with friends', detail: 'Challenges, games, Pack Activities, clubs', sets: 'Challenges to join next' },
];

// What Steps & workouts saves, and what ticks it on (the boxes it replaced).
export const STEPS_GROUP: HoundUse[] = ['steps', 'workouts', 'activities', 'strength'];

// Saved uses → the boxes ticked.
export function pickedFromUses(uses: HoundUse[]): UseId[] {
  const out = USE_CHOICES.map((c) => c.id).filter((id) => (id === 'steps' ? uses.some((u) => STEPS_GROUP.includes(u)) : uses.includes(id)));
  return out;
}

// The boxes ticked → what's saved, keeping anything not on the list
// (breathless, and the answers from before 0272).
export function usesFromPicked(picked: UseId[], before: HoundUse[]): HoundUse[] {
  const keep = before.filter((u) => !STEPS_GROUP.includes(u) && !USE_CHOICES.some((c) => c.id === u));
  const out: HoundUse[] = [...keep];
  for (const id of picked) {
    if (id === 'steps') out.push(...STEPS_GROUP);
    else out.push(id);
  }
  return [...new Set(out)];
}

const ICONS: Record<UseId, React.ComponentType<any>> = {
  steps: FootprintsIcon,
  fasting: ClockCountdownIcon,
  race: FlagCheckeredIcon,
  water: DropIcon,
  friends: UsersThreeIcon,
};

export function UsesPicker({ picked, onToggle }: { picked: UseId[]; onToggle: (id: UseId) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      {USE_CHOICES.map((u) => {
        const on = picked.includes(u.id);
        const Icon = ICONS[u.id];
        return (
          <View key={u.id} style={on ? [styles.row, styles.rowOn] : styles.row}>
            <Pressable
              onPress={() => onToggle(u.id)}
              style={styles.press}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${u.name}. ${u.detail}`}
            >
              <View style={[styles.icon, { backgroundColor: withAlpha(on ? colors.accent : colors.text, on ? 0.14 : 0.06) }]}>
                <Icon size={20} color={on ? colors.accent : withAlpha(colors.text, 0.6)} weight={on ? 'fill' : 'regular'} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.name}>{u.name}</Text>
                <Text style={styles.detail}>{u.detail}</Text>
                {on && <Text style={styles.sets}>✓ {u.sets}</Text>}
              </View>
              {on ? (
                <CheckSquareIcon size={24} color={colors.accent} weight="fill" />
              ) : (
                <SquareIcon size={24} color={withAlpha(colors.text, 0.3)} />
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.12),
      backgroundColor: colors.surface,
    },
    rowOn: { borderColor: colors.accent, borderWidth: 1.5, backgroundColor: withAlpha(colors.accent, 0.07) },
    press: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 12 },
    icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    name: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    detail: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    sets: { fontSize: 12, fontFamily: font.headingSemibold, color: colors.accentActive, marginTop: 2 },
    days: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 9, marginTop: -2 },
    daysLabel: { flex: 1, fontSize: 12.5, color: withAlpha(colors.text, 0.65), paddingLeft: 48 },
    day: {
      width: 34,
      height: 30,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
      backgroundColor: colors.bg,
    },
    dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    dayText: { fontSize: 13.5, fontFamily: font.heading, color: colors.text },
    dayTextOn: { color: '#fff' },
  });
}
