import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { color as C, font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import { GiftArt } from './GiftArt';

// Classic's card under Your day (Rc7), until Jan 7: Open, or ✕ to hide it.
export function YearRecapCard({ year, houndName, onOpen, onHide }: { year: number; houndName: string; onOpen: () => void; onHide: () => void }) {
  return (
    <Pressable onPress={onOpen} style={styles.card} accessibilityRole="button" accessibilityLabel={`Your ${year} in Hound. Open`}>
      <GiftArt size={50} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title}>Your {year} in Hound</Text>
        <Text style={styles.line}>{houndName} wrapped it up</Text>
      </View>
      <View style={styles.open}>
        <Text style={styles.openText}>Open</Text>
      </View>
      <Pressable onPress={onHide} hitSlop={10} style={styles.x} accessibilityRole="button" accessibilityLabel="Hide">
        <XIcon size={16} color={withAlpha(C.text, 0.6)} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#161826',
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: withAlpha(C.accent400, 0.3),
  },
  title: { fontFamily: font.heading, fontSize: 16, color: C.text },
  line: { fontSize: 13, color: withAlpha(C.text, 0.7) },
  open: { backgroundColor: ACT_ORANGE, borderRadius: 999, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  openText: { fontFamily: font.heading, fontSize: 14, color: '#fff' },
  x: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
});
