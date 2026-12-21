import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { color as C, font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import { HoundArt } from '../kennel/HoundArt';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { GiftArt } from './GiftArt';
import { noteYearRecap } from './yearRecapApi';

// The pop-up (Rc1): once, on the first open from Dec 26 to Jan 1, over Today
// in the yard and in Classic alike (one pop-up an open). Open it, or Later:
// it waits in the yard (the gift box) or on Today (the card).
export function YearRecapPopup({ year, yard, onOpen, onClose }: { year: number; yard: boolean; onOpen: () => void; onClose: () => void }) {
  const [kennel, setKennel] = useState<Kennel | null>(null);
  useEffect(() => {
    noteYearRecap('popup');
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);
  const name = kennel?.name ?? 'Your hound';
  const later = () => {
    noteYearRecap('later');
    onClose();
  };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={later}>
      <Pressable style={styles.backdrop} onPress={later} accessibilityLabel="Later">
        <Pressable onPress={() => {}} style={styles.card}>
          <Text style={styles.kicker}>{year} IN HOUND</Text>
          <View style={styles.art}>
            {kennel ? (
              <HoundArt
                rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
                mood="happy"
                neckId={kennel.neckId}
                headId={kennel.headId}
                faceId={kennel.faceId}
                coatId={kennel.coatId}
                ears={kennel.ears}
                tail={kennel.tail}
                markings={kennel.markings}
                breedId={kennel.breedId}
                bodyId={kennel.bodyId}
                feetId={kennel.feetId}
                size={130}
                animate={false}
              />
            ) : (
              <View style={{ width: 130, height: 130 }} />
            )}
            <View style={{ marginLeft: -30, marginBottom: 6 }}>
              <GiftArt size={92} />
            </View>
          </View>
          <Text style={styles.title}>{name} wrapped up your year</Text>
          <Text style={styles.line}>How far you went, the games, the friends, and everyone on Hound together.</Text>
          <Pressable
            onPress={() => {
              onClose();
              onOpen();
            }}
            style={styles.open}
            accessibilityRole="button"
          >
            <Text style={styles.openText}>Open it</Text>
          </Pressable>
          <Pressable onPress={later} style={styles.later} accessibilityRole="button">
            <Text style={styles.laterText}>Later · it waits {yard ? 'in your yard' : 'on Today'}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(14,15,26,0.72)', justifyContent: 'center', padding: 22 },
  card: {
    backgroundColor: '#161826',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: withAlpha(C.accent400, 0.35),
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 14,
    alignItems: 'center',
    gap: 12,
  },
  kicker: { fontFamily: font.heading, fontSize: 12, letterSpacing: 1, color: C.accent400 },
  art: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  title: { fontFamily: font.headingSemibold, fontSize: 25, lineHeight: 30, color: C.text, textAlign: 'center' },
  line: { fontSize: 15, lineHeight: 21, color: withAlpha(C.text, 0.78), textAlign: 'center' },
  open: { alignSelf: 'stretch', minHeight: 52, borderRadius: 999, backgroundColor: ACT_ORANGE, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  openText: { fontFamily: font.heading, fontSize: 17, color: '#fff' },
  later: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  laterText: { fontFamily: font.heading, fontSize: 14, color: withAlpha(C.text, 0.65) },
});
