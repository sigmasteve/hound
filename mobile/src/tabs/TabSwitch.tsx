import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// The pill switch at the top of a tab with sides (Move | Fasting; Friends,
// Clubs, Community, Pack): each side in its own colour, the one showing
// filled. A count after a label is a red dot with the number.
export function TabSwitch<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; color: string; count?: number; Icon?: React.ComponentType<any> }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors, mode } = useTheme();
  // On a filled pill: white on the light look's deep colours, navy on the dark look's bright ones.
  const onInk = mode === 'light' ? '#ffffff' : '#161826';
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Four sides fit a phone as words only; two have room for their icons.
  const icons = options.length <= 2;
  return (
    <View style={styles.row}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.pill,
              { borderColor: withAlpha(o.color, on ? 1 : 0.35) },
              on && { backgroundColor: o.color },
              pressed && { opacity: 0.8 },
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.count ? `${o.label}, ${o.count} new` : o.label}
          >
            {icons && o.Icon && <o.Icon size={15} color={on ? onInk : o.color} weight={on ? 'fill' : 'bold'} />}
            <Text style={[styles.label, { color: on ? onInk : o.color }]} numberOfLines={1}>
              {o.label}
            </Text>
            {!!o.count && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{o.count > 9 ? '9+' : o.count}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
    pill: {
      flexGrow: 1,
      flexBasis: 'auto',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: 999,
      borderWidth: 1.5,
      backgroundColor: colors.bg,
    },
    label: { fontFamily: font.headingSemibold, fontSize: 13.5 },
    badge: { minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: '#e5484d', alignItems: 'center', justifyContent: 'center' },
    badgeText: { color: '#ffffff', fontSize: 10, fontFamily: font.headingSemibold },
  });
}
