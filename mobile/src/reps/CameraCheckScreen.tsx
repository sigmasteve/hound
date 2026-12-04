import React, { useEffect, useState } from 'react';
import { noteStep } from '../diagnostics/lastCrash';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, useCameraDevice, useCameraPermission, useFrameOutput } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';

// The camera check (1.3.0, counting reps with the camera): the front
// camera through VisionCamera 5 with a frame processor (a worklet, through
// react-native-worklets), so we know frames reach the code that will find
// your pose in the release build before the rep counter ships over the
// air. The pose model (MoveNet, through react-native-fast-tflite) comes
// with it. Admin → Overview → Status → 1.3.0 checks. Loaded only when
// HAS_POSE (navigation/RootNavigator.tsx).

export function CameraCheckScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const permission = useCameraPermission();
  const device = useCameraDevice('front');
  const [seen, setSeen] = useState<{ frames: number; w: number; h: number } | null>(null);
  // If the app closes here, the next 3D or camera check says so.
  useEffect(() => {
    noteStep('Camera check');
  }, []);
  const report = (frames: number, w: number, h: number) => {
    if (frames >= 15) noteStep(null);
    setSeen({ frames, w, h });
  };
  const output = useFrameOutput({
    targetResolution: { width: 640, height: 480 },
    onFrame(frame) {
      'worklet';
      const g = globalThis as unknown as { __houndFrames?: number };
      g.__houndFrames = (g.__houndFrames ?? 0) + 1;
      if (g.__houndFrames % 15 === 0) scheduleOnRN(report, g.__houndFrames, frame.width, frame.height);
      frame.dispose();
    },
  });
  const dim = withAlpha(colors.text, 0.65);
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <BackRow label="← Admin" onBack={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>Camera check</Text>
      <Text style={[styles.small, { color: dim }]}>
        Frames counted here mean VisionCamera and its frame processor work in this build, so the camera rep counter can come by update.
      </Text>
      <View style={[styles.stage, { backgroundColor: withAlpha(colors.text, 0.06) }]}>
        {!permission.hasPermission ? (
          <Pressable onPress={() => permission.requestPermission()} style={styles.ask} accessibilityRole="button">
            <Text style={{ color: colors.accentActive, fontSize: 16 }}>Allow the camera</Text>
          </Pressable>
        ) : device ? (
          <Camera style={StyleSheet.absoluteFill} device={device} isActive outputs={[output]} />
        ) : (
          <Text style={[styles.small, { color: dim, margin: 16 }]}>No front camera found.</Text>
        )}
      </View>
      <Text style={[styles.small, { color: dim }]}>
        {seen ? `${seen.frames} frames in the frame processor · ${seen.w}×${seen.h}` : 'Waiting for frames…'}
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, gap: 10 },
  title: { fontSize: 22, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 20 },
  stage: { height: 360, borderRadius: 18, overflow: 'hidden', justifyContent: 'center' },
  ask: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
