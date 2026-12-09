import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// A shortcut menu for something held on Today (0356's game menu; 0357's
// Your day rings): a title, a line under it, and its actions. Tapping one
// closes the menu, then does it.

export interface HoldItem {
  label: string;
  sub?: string;
  icon: React.ReactNode;
  tint?: string;
  onPress: () => void;
}

export function HoldMenu({
  icon,
  title,
  sub,
  items,
  onClose,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  items: HoldItem[];
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={styles.card} onPress={() => {}} accessibilityRole="menu">
          <View style={styles.head}>
            <View style={styles.circle}>{icon}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              {sub ? (
                <Text style={styles.sub} numberOfLines={1}>
                  {sub}
                </Text>
              ) : null}
            </View>
          </View>
          {items.map((it) => (
            <Pressable
              key={it.label}
              onPress={() => {
                onClose();
                it.onPress();
              }}
              style={({ pressed }) => [styles.item, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]}
              accessibilityRole="button"
            >
              <View style={styles.itemIcon}>{it.icon}</View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemText, it.tint ? { color: it.tint } : null]}>{it.label}</Text>
                {it.sub ? <Text style={styles.itemSub}>{it.sub}</Text> : null}
              </View>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    dim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.45)', justifyContent: 'center', padding: 28 },
    card: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden', paddingBottom: 4 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 12 },
    circle: { width: 42, height: 42, borderRadius: 21, backgroundColor: withAlpha(colors.text, 0.08), alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 16.5, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    itemIcon: { width: 24, alignItems: 'center' },
    itemText: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    itemSub: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
  });
}
