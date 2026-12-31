import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon, GlobeHemisphereWestIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// Globals left off Today (Steve, Dec 31 2026: "If I do 3 or 4 challenges, it
// tends to inundate people"; T1-T3): only the ones Admin switches On Today
// are offered on Today, and the rest you could join are this one flag with a
// count of the new ones, opening Games → Join. Gone once they've been seen.
export function MoreGlobalsFlag({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (count <= 0) return null;
  return (
    <Pressable
      onPress={onPress}
      style={styles.flag}
      accessibilityRole="button"
      accessibilityLabel={`More Global challenges to join, ${count} new`}
    >
      <GlobeHemisphereWestIcon size={20} color={colors.accent} weight="fill" />
      <Text style={styles.text} numberOfLines={1}>
        More Globals to join
      </Text>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{count} new</Text>
      </View>
      <View style={{ flex: 1 }} />
      <CaretRightIcon size={16} color={withAlpha(colors.text, 0.55)} />
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    flag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: withAlpha(colors.accent, 0.1),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.45),
    },
    text: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1 },
    badge: { backgroundColor: '#e5484d', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1 },
    badgeText: { fontSize: 12, fontFamily: font.headingSemibold, color: '#fff' },
  });
}
