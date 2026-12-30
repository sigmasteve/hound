import React, { useMemo } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { HeartIcon, PencilSimpleIcon, XIcon } from 'phosphor-react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import type { RootStackParamList } from '../navigation/types';
import { noteWalks } from './walksMissing';

// NW2 and NW4: the two answers to "Your walks aren't reaching Hound".
// 'watch': three pictures of the Health app's own screens and Open Health.
// Hound asks Apple once more first (the 1.3.0 case, where asking to save
// workouts dropped reading them), then opens Health; coming back, whoever
// opened the sheet syncs and looks again. 'phone': Record a walk.

export type WalkHelpMode = 'watch' | 'phone';

const ANDROID = Platform.OS === 'android';

export function WalkHelpSheet({
  mode,
  onClose,
  onOpenedHealth,
  onAddMiles,
}: {
  mode: WalkHelpMode | null;
  onClose: () => void;
  // Called once Health is opened, so the caller looks again on coming back.
  onOpenedHealth?: () => void;
  // "Add miles by hand" in the phone answer, where the challenge allows it.
  onAddMiles?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const openHealth = async () => {
    noteWalks('sheet', 'open_health');
    await health.requestWorkoutAccess?.().catch(() => false);
    onOpenedHealth?.();
    if (ANDROID) health.openSettings?.();
    else await Linking.openURL('x-apple-health://').catch(() => {});
    onClose();
  };

  const record = () => {
    noteWalks('sheet', 'record');
    onClose();
    navigation.navigate('Record');
  };

  return (
    <Modal visible={mode !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} style={styles.close}>
            <XIcon size={20} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {mode === 'watch' ? (
            <>
              <Text style={styles.title}>Let Hound see your walks</Text>
              <Text style={styles.sub}>{ANDROID ? 'Two taps in Health Connect' : 'Three taps in the Health app'}</Text>
              {ANDROID ? (
                <>
                  <Step n={1} styles={styles} pic={<AppsPic styles={styles} label="Hound" />} text="Health Connect → Apps → Hound" />
                  <Step n={2} styles={styles} pic={<TogglePic styles={styles} label="Exercise" />} text="Turn on Exercise" />
                </>
              ) : (
                <>
                  <Step n={1} styles={styles} pic={<HealthPic styles={styles} />} text="Open Health, tap your picture" />
                  <Step n={2} styles={styles} pic={<AppsPic styles={styles} label="Hound" />} text="Apps → Hound" />
                  <Step n={3} styles={styles} pic={<TogglePic styles={styles} label="Workouts" />} text="Turn on Workouts" />
                </>
              )}
              <Button label={ANDROID ? 'Open Health Connect' : 'Open Health'} variant="primary" onPress={() => void openHealth()} />
              <Text style={styles.foot}>Come back to Hound. It checks by itself.</Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Tap Record, then walk</Text>
              <Text style={styles.sub}>Your hound walks it with you</Text>
              <RoutePic />
              <View style={styles.nums}>
                {[
                  ['2.4', 'miles'],
                  ['41:10', 'time'],
                  ['✓', 'counts'],
                ].map(([a, b]) => (
                  <View key={b} style={styles.num}>
                    <Text style={styles.numBig}>{a}</Text>
                    <Text style={styles.numSmall}>{b}</Text>
                  </View>
                ))}
              </View>
              <Button label="Record a walk" variant="primary" onPress={record} />
              {onAddMiles && (
                <Pressable
                  style={styles.add}
                  accessibilityRole="button"
                  onPress={() => {
                    onClose();
                    onAddMiles();
                  }}
                >
                  <PencilSimpleIcon size={18} color={withAlpha(colors.text, 0.7)} />
                  <Text style={styles.addText}>Forgot? Add miles by hand still works.</Text>
                  <Text style={styles.addLink}>Add ›</Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Step({ n, pic, text, styles }: { n: number; pic: React.ReactNode; text: string; styles: Styles }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepN}>
        <Text style={styles.stepNText}>{n}</Text>
      </View>
      <View style={styles.pic}>{pic}</View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

// The Health app's icon and your picture, ringed where to tap.
function HealthPic({ styles }: { styles: Styles }) {
  return (
    <View style={styles.row}>
      <View style={styles.healthIcon}>
        <HeartIcon size={24} color="#ff2d55" weight="fill" />
      </View>
      <View style={styles.avatar} />
    </View>
  );
}

function AppsPic({ styles, label }: { styles: Styles; label: string }) {
  return (
    <View style={{ width: '100%', gap: 4 }}>
      <View style={styles.listRow}>
        <Text style={styles.listMuted}>Apps</Text>
      </View>
      <View style={[styles.listRow, styles.ringed]}>
        <View style={styles.houndSquare} />
        <Text style={styles.listText}>{label} ›</Text>
      </View>
    </View>
  );
}

function TogglePic({ styles, label }: { styles: Styles; label: string }) {
  return (
    <View style={[styles.listRow, styles.ringed, { width: '100%' }]}>
      <Text style={[styles.listText, { flex: 1 }]}>{label}</Text>
      <View style={styles.toggle}>
        <View style={styles.knob} />
      </View>
    </View>
  );
}

// Your hound at the end of a walk's line.
function RoutePic() {
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={300} height={140} viewBox="0 0 330 150" accessibilityLabel="A walk's route with your hound at the end">
        <Rect width={330} height={150} rx={14} fill="#232f2a" />
        <Path d="M30 120 C 80 40, 130 140, 180 70 S 280 30, 300 60" fill="none" stroke="#b3a9f3" strokeWidth={5} strokeLinecap="round" />
        <Circle cx={30} cy={120} r={7} fill="#6fd09a" />
        <Circle cx={300} cy={60} r={16} fill="#c08a4e" />
        <Circle cx={293} cy={52} r={3} fill="#161826" />
        <Circle cx={307} cy={52} r={3} fill="#161826" />
        <Ellipse cx={300} cy={64} rx={5} ry={3.5} fill="#161826" />
      </Svg>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 8 },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    body: { padding: 20, gap: 14 },
    title: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text, textAlign: 'center' },
    sub: { fontSize: 14, color: withAlpha(colors.text, 0.65), textAlign: 'center', marginTop: -8 },
    step: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 12 },
    stepN: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    stepNText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
    pic: { width: 118, height: 64, borderRadius: 10, backgroundColor: '#f4f4f7', alignItems: 'center', justifyContent: 'center', padding: 6 },
    stepText: { flex: 1, fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    healthIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#c9c8d3', borderWidth: 2, borderColor: '#0a84ff' },
    listRow: { backgroundColor: '#fff', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
    ringed: { borderWidth: 2, borderColor: '#0a84ff' },
    listMuted: { fontSize: 10, color: '#888' },
    listText: { fontSize: 11, color: '#111', fontFamily: font.headingSemibold },
    houndSquare: { width: 12, height: 12, borderRadius: 3, backgroundColor: '#161826' },
    toggle: { width: 30, height: 18, borderRadius: 9, backgroundColor: '#34c759', justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 2 },
    knob: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' },
    foot: { fontSize: 13, color: withAlpha(colors.text, 0.65), textAlign: 'center' },
    nums: { flexDirection: 'row', gap: 8 },
    num: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    numBig: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    numSmall: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    add: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 14, padding: 12, minHeight: 44 },
    addText: { flex: 1, fontSize: 13, color: withAlpha(colors.text, 0.7) },
    addLink: { fontSize: 13, color: colors.accent, fontFamily: font.headingSemibold },
  });
}
