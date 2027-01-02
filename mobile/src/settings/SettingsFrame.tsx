import React, { useMemo } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { makeSettingsStyles } from './settingsStyles';

// One Settings page: its title, then its cards, scrolling.
export function SettingsFrame({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={text.h2} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}
