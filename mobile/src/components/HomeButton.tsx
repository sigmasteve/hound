import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { StackActions, useNavigation } from '@react-navigation/native';
import { ArrowLeftIcon, HouseIcon, XIcon } from 'phosphor-react-native';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';

// Home is one tap away from every screen opened over the tabs (Steve, Dec
// 2026: "Home should be one-click away"; mock-up "A with a house",
// claude.ai/artifact/MFQH25sJXatYLYKtAstFBT): a round house at the right
// of the screen's Back row. It returns to the Today already at the bottom
// of the stack (popTo, never a second copy on top) and clears everything
// above it.
export function HomeButton({ size = 40 }: { size?: number }) {
  const { colors } = useTheme();
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={() => navigation.dispatch(StackActions.popTo('Main', { tab: 'home' }))}
      hitSlop={(44 - size) / 2 + 4}
      accessibilityRole="button"
      accessibilityLabel="Go to Today"
      style={({ pressed }) => [
        styles.home,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: withAlpha(colors.accent, 0.16) },
        pressed && { opacity: 0.7 },
      ]}
    >
      <HouseIcon size={Math.round(size * 0.5)} color={colors.accentActive} weight="bold" />
    </Pressable>
  );
}

// The screens whose Back is a small text button ("← Back", "← Clubs"): that
// button on the left and the house on the right, one row.
export function BackRow({ label, onBack, icon = 'back' }: { label: string; onBack: () => void; icon?: 'back' | 'close' }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Button
        label={label}
        variant="ghost"
        small
        icon={icon === 'close' ? <XIcon size={13} color={colors.accent} /> : <ArrowLeftIcon size={13} color={colors.accent} />}
        onPress={onBack}
      />
      <HomeButton />
    </View>
  );
}

const styles = StyleSheet.create({
  // Always the right end of its row, whatever else the row holds.
  home: { alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
});
