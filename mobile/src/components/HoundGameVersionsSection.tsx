import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { timeAgo } from '../friends/activityFeed';
import type { AdminUserSummary } from '../admin/adminApi';
import {
  getHoundGameVersions,
  setHoundGameVersions,
  type HoundGameVersionPerson,
  type HoundGameVersions,
} from '../admin/houndGameApi';

// Admin → Overview → Hound Game → Versions (0508): everyone who has signed in
// to the game by the version they're on, oldest first, then "Not known yet"
// (before the game sent its real version), then the version that's out with
// its two links. hg_hello hands the links to the phones behind it; a blank
// version shows nobody a message. Test accounts left out.

const PHONE: Record<string, string> = { ios: 'iPhone', ipad: 'iPad', android: 'Android' };
const SHOW = 8;

export function HoundGameVersionsSection({ onOpenUser }: { onOpenUser?: (u: AdminUserSummary) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [v, setV] = useState<HoundGameVersions | null | undefined>(undefined);
  const [draft, setDraft] = useState({ version: '', ios: '', android: '' });
  const [saving, setSaving] = useState(false);

  const take = useCallback((d: HoundGameVersions | null) => {
    setV(d);
    if (d) setDraft({ version: d.newest.version ?? '', ios: d.newest.ios ?? '', android: d.newest.android ?? '' });
  }, []);
  const load = useCallback(() => {
    getHoundGameVersions()
      .then(take)
      .catch(() => setV(null));
  }, [take]);
  useFocusEffect(load);

  if (v === undefined) return null;
  if (!v) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Versions</Text>
        <Text style={styles.note}>Not on this server yet (run 0508).</Text>
      </Card>
    );
  }

  const save = async () => {
    setSaving(true);
    try {
      take(await setHoundGameVersions(draft));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const top =
    v.newest.version == null
      ? `${v.players} ${v.players === 1 ? 'player' : 'players'} · no version set`
      : `${v.onNewest ?? 0} of ${v.players} on ${v.newest.version}`;
  const changed =
    draft.version.trim() !== (v.newest.version ?? '') ||
    draft.ios.trim() !== (v.newest.ios ?? '') ||
    draft.android.trim() !== (v.newest.android ?? '');

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={text.h4}>Versions</Text>
      <Text style={styles.top}>{top}</Text>
      {v.versions.map((g) => (
        <Group
          key={g.version}
          title={g.version}
          newest={v.newest.version === g.version}
          people={g.people}
          onOpenUser={onOpenUser}
          styles={styles}
          colors={colors}
        />
      ))}
      {v.unknown.length > 0 && (
        <Group title="Not known yet" people={v.unknown} onOpenUser={onOpenUser} styles={styles} colors={colors} />
      )}
      {v.players === 0 && <Text style={styles.note}>Nobody has signed in to the game yet.</Text>}

      <View style={styles.divider} />
      <Text style={styles.head}>The version that’s out</Text>
      {(
        [
          ['version', 'Version (blank: no message)', '1.1.0'],
          ['ios', 'iPhone and iPad link', 'itms-beta:// or https://'],
          ['android', 'Android link', 'https://'],
        ] as const
      ).map(([key, label, hint]) => (
        <View key={key} style={{ gap: 4 }}>
          <Text style={styles.statK}>{label}</Text>
          <TextInput
            value={draft[key]}
            onChangeText={(t) => setDraft((d) => ({ ...d, [key]: t }))}
            placeholder={hint}
            placeholderTextColor={withAlpha(colors.text, 0.35)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={key === 'version' ? 'numbers-and-punctuation' : 'url'}
            style={styles.input}
            accessibilityLabel={label}
          />
        </View>
      ))}
      <Text style={styles.note}>
        {v.newest.version == null
          ? 'No version set, so nobody sees a message.'
          : `${v.wouldSee} ${v.wouldSee === 1 ? 'person' : 'people'} behind ${v.newest.version} would see the message (a phone with no link for it sees nothing).`}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <Button label={saving ? 'Saving…' : 'Save'} small disabled={saving || !changed} onPress={() => void save()} />
      </View>
    </Card>
  );
}

function Group({
  title,
  newest,
  people,
  onOpenUser,
  styles,
  colors,
}: {
  title: string;
  newest?: boolean;
  people: HoundGameVersionPerson[];
  onOpenUser?: (u: AdminUserSummary) => void;
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? people : people.slice(0, SHOW);
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.head}>
        {title}
        {newest ? ' · newest' : ''}
        <Text style={styles.note}>{`  ${people.length}`}</Text>
      </Text>
      {shown.map((p) => (
        <Pressable
          key={p.id}
          onPress={onOpenUser ? () => onOpenUser(p) : undefined}
          disabled={!onOpenUser}
          style={styles.person}
          accessibilityRole={onOpenUser ? 'button' : undefined}
          accessibilityLabel={`${p.displayName}, ${p.phone ? PHONE[p.phone] : 'phone not known'}, played ${timeAgo(p.lastAt)} ago`}
        >
          <Text style={styles.name} numberOfLines={1}>
            {p.displayName}
          </Text>
          <Text style={styles.note}>{p.phone ? PHONE[p.phone] : '–'}</Text>
          <Text style={[styles.note, { width: 40, textAlign: 'right' }]}>{timeAgo(p.lastAt)}</Text>
          {onOpenUser && <CaretRightIcon size={12} color={withAlpha(colors.text, 0.4)} />}
        </Pressable>
      ))}
      {people.length > SHOW && (
        <Pressable onPress={() => setAll((a) => !a)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.more}>{all ? 'Show fewer' : `Show all ${people.length}`}</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    top: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    head: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    name: { flex: 1, fontSize: 13.5, color: colors.text },
    more: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent },
    person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: withAlpha(colors.text, 0.15) },
    input: {
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
    },
  });
}
