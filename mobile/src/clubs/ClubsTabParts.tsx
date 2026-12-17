import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { BellSlashIcon, CaretRightIcon, PushPinIcon, PushPinSlashIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HoldMenu } from '../home/HoldMenu';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ClubBadge, CLUB_COLORS } from './clubLook';
import { noteClubsTab, pinClub, type ClubTabRow } from './clubsApi';
import { clubLine, isNew, MAX_PINS } from './clubsTabView';

// The pieces of the Clubs tab with many clubs (0407): a club's row and its
// pinned card, both with what's going on in it and a red count for what's
// new, and hold-to-pin.

export function NewCount({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <View style={[stylesFixed.count, { backgroundColor: '#e5484d' }]}>
      <Text style={stylesFixed.countText}>{n}</Text>
    </View>
  );
}

export function ClubTabRowView({
  c,
  onOpen,
  onHold,
  last,
  right,
}: {
  c: ClubTabRow;
  onOpen: () => void;
  onHold?: () => void;
  last?: boolean;
  right?: React.ReactNode;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const line = clubLine(c);
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onHold}
      delayLongPress={350}
      style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      accessibilityLabel={`${c.name}. ${line.text}`}
      accessibilityHint={onHold ? 'Hold to pin or unpin' : undefined}
    >
      <ClubBadge sport={c.sport} color={c.color} size={38} games={c.games} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {c.name}
        </Text>
        <Text style={[styles.line, line.hot && { color: mode === 'light' ? '#a8560c' : '#f5a54a' }]} numberOfLines={1}>
          {line.text}
        </Text>
      </View>
      {c.pinnedAt && !right && <PushPinIcon size={13} color={withAlpha(colors.text, 0.4)} weight="fill" />}
      {c.muted && <BellSlashIcon size={13} color={withAlpha(colors.text, 0.4)} />}
      <NewCount n={isNew(c) ? c.fresh : 0} />
      {right ?? <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />}
    </Pressable>
  );
}

export function PinnedClubCard({ c, onOpen, onHold }: { c: ClubTabRow; onOpen: () => void; onHold: () => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const line = clubLine(c);
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onHold}
      delayLongPress={350}
      style={({ pressed }) => [styles.pinned, { borderTopColor: CLUB_COLORS[c.color] }, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${c.name}, pinned. ${line.text}`}
      accessibilityHint="Hold to unpin"
    >
      <View style={styles.pinnedTop}>
        <ClubBadge sport={c.sport} color={c.color} size={40} games={c.games} />
        <NewCount n={isNew(c) ? c.fresh : 0} />
      </View>
      <Text style={styles.pinnedName} numberOfLines={2}>
        {c.name}
      </Text>
      <Text style={[styles.line, line.hot && { color: mode === 'light' ? '#a8560c' : '#f5a54a' }]} numberOfLines={2}>
        {line.text}
      </Text>
    </Pressable>
  );
}

// Hold a club: pin it to the top of the tab (up to 3), or unpin it.
export function useClubHold(onChanged: () => void, onOpen: (c: ClubTabRow) => void) {
  const { colors } = useTheme();
  const [held, setHeld] = useState<ClubTabRow | null>(null);
  const toggle = async (c: ClubTabRow) => {
    setHeld(null);
    const on = !c.pinnedAt;
    try {
      await pinClub(c.id, on);
      noteClubsTab(on ? 'pin' : 'unpin');
      onChanged();
    } catch (e) {
      Alert.alert(on ? 'Couldn’t pin it' : 'Couldn’t unpin it', e instanceof Error ? e.message : 'Try again.');
    }
  };
  const menu = held ? (
    <HoldMenu
      icon={<ClubBadge sport={held.sport} color={held.color} size={34} games={held.games} />}
      title={held.name}
      sub={clubLine(held).text}
      onClose={() => setHeld(null)}
      items={[
        held.pinnedAt
          ? { label: 'Unpin', sub: 'Off the top of Together → Clubs', icon: <PushPinSlashIcon size={18} color={colors.text} />, onPress: () => void toggle(held) }
          : { label: 'Pin to the top', sub: `Up to ${MAX_PINS} clubs, as big cards`, icon: <PushPinIcon size={18} color={colors.text} />, onPress: () => void toggle(held) },
        {
          label: 'Open the club',
          icon: <CaretRightIcon size={18} color={colors.text} />,
          onPress: () => {
            const c = held;
            setHeld(null);
            onOpen(c);
          },
        },
      ]}
    />
  ) : null;
  return { hold: setHeld, menu, toggle };
}

const stylesFixed = StyleSheet.create({
  count: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#fff', fontSize: 11.5, fontFamily: font.headingSemibold },
});

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
    rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
    name: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    line: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    pinned: {
      width: 150,
      gap: 6,
      padding: 12,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderTopWidth: 4,
    },
    pinnedTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    pinnedName: { fontFamily: font.headingSemibold, fontSize: 14.5, lineHeight: 18, color: colors.text, minHeight: 36 },
  });
}
