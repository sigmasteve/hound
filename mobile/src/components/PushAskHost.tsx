import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import { HoundArt } from '../kennel/HoundArt';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { askForPush } from '../notifications/pushPermission';
import { notePushAsk, onPushAsk, pushAskClosed, type PushAskOffer } from '../notifications/pushAsk';

// The moment's ask (notifications/pushAsk.ts), over whatever screen asked:
// your hound, what just happened and what notifications would tell you,
// then Turn on (the phone's own prompt) or Not now. Mounted once, in
// RootNavigator.
export function PushAskHost() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [offer, setOffer] = useState<PushAskOffer | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => onPushAsk(setOffer), []);

  if (!offer) return null;

  const close = (later: boolean) => {
    setOffer(null);
    pushAskClosed(later).catch(() => {});
  };
  const notNow = () => {
    notePushAsk(offer.place, 'later');
    close(true);
  };
  const turnOn = async () => {
    if (!user?.id) return close(false);
    setAsking(true);
    notePushAsk(offer.place, 'yes');
    const result = await askForPush(user.id).catch(() => null);
    if (result === 'granted') notePushAsk(offer.place, 'granted');
    else if (result === 'denied') notePushAsk(offer.place, 'denied');
    setAsking(false);
    // Whatever they picked, the phone has answered: no more asks.
    close(false);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={notNow}>
      <View style={styles.dim}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.hound}>
            <HoundArt rank="pup" mood="happy" size={64} animate={false} variant="avatar" />
          </View>
          <Text style={styles.title}>{offer.title}</Text>
          <Text style={styles.body}>{offer.body}</Text>
          <Text style={styles.foot}>You can pick what you get anytime in Settings.</Text>
          <View style={styles.buttons}>
            <Pressable onPress={notNow} disabled={asking} hitSlop={8} accessibilityRole="button" style={styles.later}>
              <Text style={styles.laterText}>Not now</Text>
            </Pressable>
            <View style={{ flex: 1 }}>
              <Button label={asking ? 'Turning on…' : 'Turn on notifications'} variant="primary" block disabled={asking} onPress={turnOn} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    dim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.5)', justifyContent: 'flex-end', padding: 16, paddingBottom: 36 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 18,
      paddingTop: 40,
      gap: 8,
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.35),
    },
    hound: {
      position: 'absolute',
      top: -34,
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.35),
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    title: { fontSize: 19, fontFamily: font.heading, color: colors.text, textAlign: 'center' },
    body: { fontSize: 14, lineHeight: 20, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
    foot: { fontSize: 12, color: withAlpha(colors.text, 0.5), textAlign: 'center' },
    buttons: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
    later: { paddingHorizontal: 10, paddingVertical: 10 },
    laterText: { fontSize: 14.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
  });
}
