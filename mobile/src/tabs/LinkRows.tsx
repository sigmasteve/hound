import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

export interface LinkRow {
  label: string;
  Icon: React.ComponentType<any>;
  detail?: string | null;
  tone?: 'good' | 'warn';
  onPress: () => void;
}

// A titled card of rows, each an icon in the tab's colour, a name, a line
// and a caret (the Move tab's More, the Hound tab's App).
export function LinkRows({ title, rows, tint }: { title?: string; rows: LinkRow[]; tint: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: 6 }}>
      {title ? <Text style={styles.title}>{title.toUpperCase()}</Text> : null}
      <View style={styles.card}>
        {rows.map(({ label, Icon, detail, tone, onPress }, i) => (
          <Pressable
            key={label}
            onPress={onPress}
            style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={detail ? `${label}. ${detail}` : label}
          >
            <View style={[styles.icon, { backgroundColor: withAlpha(tint, 0.15) }]}>
              <Icon size={18} color={tint} />
            </View>
            <Text style={styles.label}>{label}</Text>
            {detail ? (
              <Text style={[styles.detail, tone === 'good' && { color: colors.green }, tone === 'warn' && { color: colors.amber }]} numberOfLines={1}>
                {detail}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    title: { marginLeft: 4, fontSize: 12, letterSpacing: 1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    card: { borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    icon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    label: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    detail: { flex: 1, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.55) },
  });
}
