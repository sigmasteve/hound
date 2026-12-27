import React, { useEffect, useMemo } from 'react';
import { Image, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { LEGENDS_SITE, openLegends } from './openLegends';
import { noteLegends } from './useHoundLegends';

// The Kennel's Legends tile for someone without the game (0511): Moss's
// picture, one line and the story on the website. No store links while the
// game is in testing (Steve, Dec 2026); "Open it" tries the game in case
// they have it on this phone and Hound hasn't heard yet.
const MOSS = 'https://houndchallenge.net/media/legends/moss.jpg';

export function LegendsSheet({ houndName, onClose }: { houndName: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  useEffect(() => {
    noteLegends('sheet', 'seen');
  }, []);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.picture}>
            <Image source={{ uri: MOSS }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="Moss, in Hound Legends" />
            <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={16} color="#fff" weight="bold" />
            </Pressable>
          </View>
          <Text style={styles.title}>Hound Legends</Text>
          <Text style={styles.sub}>{houndName}&rsquo;s adventure with Moss. Its own app, with your Hound account.</Text>
          <Button
            label="See the story"
            variant="primary"
            block
            onPress={() => {
              noteLegends('sheet', 'story');
              Linking.openURL(LEGENDS_SITE).catch(() => {});
              onClose();
            }}
          />
          <Button
            label="I have it: open it"
            block
            onPress={async () => {
              noteLegends('sheet', 'tap');
              const opened = await openLegends('open');
              noteLegends('sheet', opened);
              onClose();
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 16,
      paddingBottom: 36,
      gap: 10,
    },
    picture: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, overflow: 'hidden', backgroundColor: '#243a2c' },
    close: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: 'rgba(22,24,38,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontFamily: font.headingSemibold, fontSize: 20, color: colors.text, marginTop: 4 },
    sub: { fontSize: 14, color: withAlpha(colors.text, 0.65), marginBottom: 4 },
  });
}
