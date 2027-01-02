import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { TEXT_SIZES, useTextSize } from '../theme/textSize';
import { distanceUnitChosen, regionName, setDistanceUnit, useDistanceUnit } from '../units/distance';
import { makeSettingsStyles, type SettingsStyles } from './settingsStyles';
import { SettingsFrame } from './SettingsFrame';
import { PAGE_TITLE } from './pages';

// Settings → Text size & distance (it was the Appearance card).
export function DisplayPage() {
  const { colors } = useTheme();
  const { size: textSize, setSize: setTextSize } = useTextSize();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);
  return (
    <SettingsFrame title={PAGE_TITLE.display}>
      <Card style={{ gap: 14 }} elevated={false}>
        {/* Dark or light moved to Today → Customize Today (Steve, Dec 2026). */}
        <Text style={styles.footNote}>Dark or light: Today → Customize Today, at the bottom of Today.</Text>
        {/* K-07: bigger, clearer text everywhere in the app. */}
        <View style={{ gap: 8 }}>
          <Text style={styles.sourceName}>Text size</Text>
          <View style={styles.sizeRow}>
            {TEXT_SIZES.map((t) => {
              const on = textSize === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[
                    styles.sizeChip,
                    on && {
                      backgroundColor: colors.accent,
                      borderColor: colors.accent,
                    },
                  ]}
                  onPress={() => setTextSize(t.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${t.name} text`}
                >
                  <Text style={[styles.sizeChipText, on && { color: '#ffffff' }]}>{t.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.footNote}>
            Makes every screen's text bigger and clearer. Your phone's own text size setting still applies on top.
          </Text>
        </View>
        {/* Kilometres or miles (0351): every distance in Hound follows it. */}
        <DistanceChoice styles={styles} accent={colors.accent} />
      </Card>
    </SettingsFrame>
  );
}

// Kilometres or miles (0351), from the phone's region until picked.
function DistanceChoice({ styles, accent }: { styles: SettingsStyles; accent: string }) {
  const unit = useDistanceUnit();
  const region = regionName();
  const opts: { id: 'km' | 'mi'; name: string }[] = [
    { id: 'km', name: 'Kilometres' },
    { id: 'mi', name: 'Miles' },
  ];
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.sourceName}>Distance</Text>
      <View style={styles.sizeRow}>
        {opts.map((o) => {
          const on = unit === o.id;
          return (
            <Pressable
              key={o.id}
              style={[styles.sizeChip, on && { backgroundColor: accent, borderColor: accent }]}
              onPress={() => setDistanceUnit(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.name}
            >
              <Text style={[styles.sizeChipText, on && { color: '#ffffff' }]}>{o.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.footNote}>
        {!distanceUnitChosen() && region ? `Set from your phone's region: ${region}. ` : ''}
        Every distance in Hound follows this: walks you record, Move, Journeys and distance challenges.
      </Text>
    </View>
  );
}
