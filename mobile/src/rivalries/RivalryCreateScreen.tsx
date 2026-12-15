import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlusIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { createRivalry, myOrganizedClubs, RIVALRY_COLORS, rivalryHex, type NewSide, type RivalryColor } from './rivalriesApi';

// Start a rivalry (0411; Roster1 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// a name, when, how long, and the sides. An admin can make sides that stand
// alone (UGA vs UAB); a club's owner or organizer makes sides from clubs they
// run (the club's members can all be added with one tap). The maker captains
// every side; a club's organizers captain its side.
const DAYS = [7, 14, 21, 30];

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function RivalryCreateScreen({
  clubId,
  onBack,
  onCreated,
}: {
  clubId?: string;
  onBack: () => void;
  onCreated: (rivalryId: string) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  const admin = !!user?.isAdmin;
  const [clubs, setClubs] = useState<{ id: string; name: string; members: number }[]>([]);
  const [name, setName] = useState('');
  const [start, setStart] = useState<'today' | 'tomorrow' | 'monday'>('monday');
  const [days, setDays] = useState(14);
  const [sides, setSides] = useState<NewSide[]>([
    { name: '', color: 'red', club_id: clubId ?? null },
    { name: '', color: 'blue', club_id: null },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    myOrganizedClubs()
      .then((c) => {
        setClubs(c);
        if (clubId) {
          const mine = c.find((x) => x.id === clubId);
          if (mine) setSides((s) => s.map((x, i) => (i === 0 ? { ...x, name: x.name || mine.name.slice(0, 30) } : x)));
        }
      })
      .catch(() => {});
  }, [clubId]);

  const startsOn = useMemo(() => {
    const d = new Date();
    if (start === 'tomorrow') d.setDate(d.getDate() + 1);
    if (start === 'monday') d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
    return isoDay(d);
  }, [start]);

  const update = (i: number, p: Partial<NewSide>) => setSides((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const ok =
    name.trim().length >= 2 &&
    sides.every((x) => x.name.trim().length >= 2 && (admin || !!x.club_id)) &&
    new Set(sides.map((x) => x.name.trim().toLowerCase())).size === sides.length;

  const save = async () => {
    setSaving(true);
    try {
      const id = await createRivalry(name.trim(), startsOn, days, sides.map((x) => ({ ...x, name: x.name.trim() })));
      onCreated(id);
    } catch (e) {
      Alert.alert('Couldn’t start it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <BackRow label="Back" onBack={onBack} />
        <Text style={text.h2}>Start a rivalry</Text>
        <Text style={styles.note}>Teams take each other on in Move points. Each side’s score is its average a member, so a small team can beat a big one.</Text>

        <Text style={styles.label}>Name</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={60}
          placeholder="UGA vs UAB"
          placeholderTextColor={withAlpha(colors.text, 0.35)}
          style={styles.input}
        />

        <Text style={styles.label}>Starts</Text>
        <View style={styles.chips}>
          {(['today', 'tomorrow', 'monday'] as const).map((k) => (
            <Chip key={k} on={start === k} label={k === 'monday' ? 'Next Monday' : k === 'today' ? 'Today' : 'Tomorrow'} onPress={() => setStart(k)} styles={styles} />
          ))}
        </View>
        <Text style={styles.label}>How long</Text>
        <View style={styles.chips}>
          {DAYS.map((d) => (
            <Chip key={d} on={days === d} label={`${d} days`} onPress={() => setDays(d)} styles={styles} />
          ))}
        </View>

        <Text style={styles.label}>Sides</Text>
        {sides.map((x, i) => (
          <View key={i} style={[styles.side, { borderColor: withAlpha(rivalryHex(x.color), 0.7) }]}>
            <View style={styles.row}>
              <View style={[styles.swatch, { backgroundColor: rivalryHex(x.color) }]} />
              <TextInput
                value={x.name}
                onChangeText={(t) => update(i, { name: t })}
                maxLength={30}
                placeholder={`Side ${i + 1}: a school, club, church, company`}
                placeholderTextColor={withAlpha(colors.text, 0.35)}
                style={[styles.input, { flex: 1 }]}
              />
              {sides.length > 2 ? (
                <Pressable hitSlop={8} onPress={() => setSides((s) => s.filter((_, j) => j !== i))} accessibilityLabel="Remove this side">
                  <XIcon size={16} color={withAlpha(colors.text, 0.5)} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.chips}>
              {RIVALRY_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => update(i, { color: c as RivalryColor })}
                  style={[styles.colorDot, { backgroundColor: rivalryHex(c) }, x.color === c && styles.colorOn]}
                  accessibilityLabel={c}
                />
              ))}
            </View>
            {clubs.length || !admin ? (
              <View style={styles.chips}>
                {admin ? <Chip on={!x.club_id} label="No club" onPress={() => update(i, { club_id: null })} styles={styles} /> : null}
                {clubs.map((c) => (
                  <Chip key={c.id} on={x.club_id === c.id} label={`${c.name} · ${c.members}`} onPress={() => update(i, { club_id: c.id, name: x.name || c.name.slice(0, 30) })} styles={styles} />
                ))}
                {!admin && !clubs.length ? <Text style={styles.note}>Each side is a club you run. Start a club first.</Text> : null}
              </View>
            ) : null}
          </View>
        ))}
        {sides.length < 8 ? (
          <Button
            label="Add a side"
            variant="ghost"
            small
            icon={<PlusIcon size={14} color={colors.accent} />}
            onPress={() => setSides((s) => [...s, { name: '', color: RIVALRY_COLORS[s.length % RIVALRY_COLORS.length], club_id: null }])}
          />
        ) : null}

        <Text style={styles.note}>Next: each side gets a team code to share, and you can paste a list of emails. People who get the email tap one button and they’re on the team.</Text>
        <Button label={saving ? 'Starting…' : 'Start the rivalry'} block disabled={!ok || saving} onPress={save} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Chip({ on, label, onPress, styles }: { on: boolean; label: string; onPress: () => void; styles: ReturnType<typeof makeStyles> }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 12, paddingBottom: 60 },
    note: { fontSize: 13.5, color: withAlpha(colors.text, 0.65) },
    label: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7), marginTop: 6 },
    input: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.16),
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    chip: { borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: { fontSize: 13, color: colors.text },
    chipTextOn: { color: '#161826', fontFamily: font.headingSemibold },
    side: { borderRadius: 16, borderWidth: 1.5, padding: 12, gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    swatch: { width: 14, height: 14, borderRadius: 7 },
    colorDot: { width: 26, height: 26, borderRadius: 13 },
    colorOn: { borderWidth: 3, borderColor: colors.text },
  });
}
