import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MagnifyingGlassIcon, PushPinIcon } from 'phosphor-react-native';
import { BackRow } from '../components/HomeButton';
import { Card } from '../components/Card';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getClubsTab, noteClubsTab, type ClubTabRow } from '../clubs/clubsApi';
import { byNewThenName, CLUB_GROUPS, groupOf, type ClubGroup } from '../clubs/clubsTabView';
import { ClubTabRowView, useClubHold } from '../clubs/ClubsTabParts';

// Your clubs, all of them (0407): the Clubs tab's "All N clubs". A search and
// a chip per type (Walking, Hiking and Cycling together), something new first
// and then A to Z, and a pin on each row (Steve, Dec 2026: "See all should
// open B format").
export function YourClubsScreen({ onBack, onOpenClub }: { onBack: () => void; onOpenClub: (clubId: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [clubs, setClubs] = useState<ClubTabRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ClubGroup | null>(null);
  const noted = useRef({ search: false, filter: false });

  const load = useCallback(() => {
    getClubsTab()
      .then((t) => setClubs(t.clubs))
      .catch(() => setClubs((c) => c ?? []));
  }, []);
  useFocusEffect(load);
  useEffect(() => noteClubsTab('see_all'), []);

  const open = (c: ClubTabRow) => {
    noteClubsTab('open_all');
    onOpenClub(c.id);
  };
  const { hold, menu, toggle } = useClubHold(load, open);

  const groups = useMemo(
    () => CLUB_GROUPS.map((g) => ({ ...g, n: (clubs ?? []).filter((c) => groupOf(c.sport) === g.id).length })).filter((g) => g.n > 0),
    [clubs],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (clubs ?? [])
      .filter((c) => (group ? groupOf(c.sport) === group : true))
      .filter((c) => (q ? c.name.toLowerCase().includes(q) : true))
      .sort(byNewThenName);
  }, [clubs, query, group]);

  const pickGroup = (g: ClubGroup | null) => {
    setGroup(g);
    if (g && !noted.current.filter) {
      noted.current.filter = true;
      noteClubsTab('filter');
    }
  };
  const type = (t: string) => {
    setQuery(t);
    if (t && !noted.current.search) {
      noted.current.search = true;
      noteClubsTab('search');
    }
  };

  const chip = (id: ClubGroup | null, label: string) => {
    const on = group === id;
    return (
      <Pressable key={label} onPress={() => pickGroup(on && id ? null : id)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
        <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View style={styles.top}>
        <BackRow label="Clubs" onBack={onBack} />
        <Text style={styles.title}>Your clubs{clubs ? ` · ${clubs.length}` : ''}</Text>
        <View style={styles.search}>
          <MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />
          <TextInput
            maxFontSizeMultiplier={1.3}
            value={query}
            onChangeText={type}
            placeholder="Find in your clubs"
            placeholderTextColor={withAlpha(colors.text, 0.45)}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>
        {groups.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {chip(null, `All ${clubs?.length ?? 0}`)}
            {groups.map((g) => chip(g.id, `${g.label} ${g.n}`))}
          </ScrollView>
        )}
        <Text style={styles.small}>Something new first, then A to Z · hold one or tap its pin to pin it to the top</Text>
      </View>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {!clubs ? (
          <ActivityIndicator color={colors.accent} />
        ) : shown.length === 0 ? (
          <Text style={styles.small}>{query ? 'No club of yours matches that.' : 'No clubs here yet.'}</Text>
        ) : (
          <Card style={{ gap: 0, paddingVertical: 4 }} elevated={false}>
            {shown.map((c, i) => (
              <ClubTabRowView
                key={c.id}
                c={c}
                last={i === shown.length - 1}
                onOpen={() => open(c)}
                onHold={() => hold(c)}
                right={
                  <Pressable onPress={() => void toggle(c)} hitSlop={10} accessibilityRole="button" accessibilityLabel={c.pinnedAt ? `Unpin ${c.name}` : `Pin ${c.name} to the top`}>
                    <PushPinIcon size={18} color={c.pinnedAt ? colors.accentActive : withAlpha(colors.text, 0.3)} weight={c.pinnedAt ? 'fill' : 'regular'} />
                  </Pressable>
                }
              />
            ))}
          </Card>
        )}
      </ScrollView>
      {menu}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    top: { paddingHorizontal: 16, gap: 10, paddingBottom: 8 },
    title: { fontFamily: font.headingSemibold, fontSize: 26, color: colors.text },
    container: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 60 },
    search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface, minHeight: 44 },
    searchInput: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 10 },
    chips: { gap: 6, paddingRight: 16 },
    chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.15) },
    chipOn: { borderColor: colors.accent, backgroundColor: colors.accent },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    chipTextOn: { color: '#fff' },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
  });
}
