import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Canvas, useFrame } from '@react-three/fiber/native';
import type { Mesh } from 'three';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';

// The 3D check (1.3.0, issue #494): a spinning cube through expo-gl,
// three and @react-three/fiber, so we know GL works in the release build
// before a 3D screen ships over the air. Admin → Overview → Status → 1.3.0
// checks. Loaded only when HAS_3D (navigation/RootNavigator.tsx).

function Cube({ onFrame }: { onFrame: () => void }) {
  const ref = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (!ref.current) return;
    ref.current.rotation.x += dt * 0.7;
    ref.current.rotation.y += dt * 1.1;
    onFrame();
  });
  return (
    <mesh ref={ref}>
      <boxGeometry args={[1.6, 1.6, 1.6]} />
      <meshStandardMaterial color="#7b6ee0" />
    </mesh>
  );
}

export function GLCheckScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const frames = useRef(0);
  const [shown, setShown] = useState(0);
  const onFrame = () => {
    frames.current += 1;
    if (frames.current % 30 === 0) setShown(frames.current);
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <BackRow label="← Admin" onBack={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>3D check</Text>
      <Text style={[styles.small, { color: withAlpha(colors.text, 0.65) }]}>
        A spinning cube means expo-gl, three and React Three Fiber work in this build, so 3D screens can come by update.
      </Text>
      <View style={[styles.stage, { backgroundColor: withAlpha(colors.text, 0.06) }]}>
        <Canvas camera={{ position: [0, 0, 4.5], fov: 50 }}>
          <ambientLight intensity={0.6} />
          <directionalLight position={[3, 4, 5]} intensity={1.4} />
          <Cube onFrame={onFrame} />
        </Canvas>
      </View>
      <Text style={[styles.small, { color: withAlpha(colors.text, 0.65) }]}>{shown > 0 ? `${shown} frames drawn` : 'Starting GL…'}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, gap: 10 },
  title: { fontSize: 22, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 20 },
  stage: { height: 320, borderRadius: 18, overflow: 'hidden' },
});
