import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from '../components/Text';
import { HAS_3D } from '../health/nativeBuild';
import { font } from '../theme/tokens';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { Ballpark3DProps } from './Ballpark3D';
import type { ParkCam } from './hit';

// What the Home Run Derby and Baseball's at-bat share for the 3D ballpark,
// without loading three: the lazy loader (behind HAS_3D, 1.3.0), the 3D
// switch and the camera after contact, both kept on the phone (the camera
// shared by both screens), your hound's Kennel look, and the camera pills.

let Park3D: React.ComponentType<Ballpark3DProps> | null = null;
export function ballpark3D(): React.ComponentType<Ballpark3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // Only now: three and React Three Fiber load with it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Park3D) Park3D = require('./Ballpark3D').Ballpark3D as React.ComponentType<Ballpark3DProps>;
  } catch {
    return null;
  }
  return Park3D;
}

const CAM_KEY = 'hound.park.cam';
const CAMS: { id: ParkCam; label: string }[] = [
  { id: 'follow', label: 'Follow' },
  { id: 'plate', label: 'Plate' },
  { id: 'side', label: 'Side' },
];

// 3D on (by default on 1.3.0) or off for this screen, the camera after
// contact (Follow by default; Steve: "follow with Plate and Side to
// switch"), and your hound's look.
export function useBallpark(viewKey: string): {
  in3D: boolean;
  setIn3D: (on: boolean) => void;
  cam: ParkCam;
  setCam: (c: ParkCam) => void;
  look: HoundLook;
} {
  const [in3D, set3D] = useState(HAS_3D);
  const [cam, setCamState] = useState<ParkCam>('follow');
  const [kennel, setKennel] = useState<Kennel | null>(null);
  useEffect(() => {
    if (!HAS_3D) return;
    AsyncStorage.multiGet([viewKey, CAM_KEY])
      .then((rows) => {
        const m = new Map(rows);
        if (m.get(viewKey) === '0') set3D(false);
        const c = m.get(CAM_KEY);
        if (c === 'plate' || c === 'side' || c === 'follow') setCamState(c);
      })
      .catch(() => {});
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [viewKey]);
  const setIn3D = (on: boolean) => {
    set3D(on);
    AsyncStorage.setItem(viewKey, on ? '1' : '0').catch(() => {});
  };
  const setCam = (c: ParkCam) => {
    setCamState(c);
    AsyncStorage.setItem(CAM_KEY, c).catch(() => {});
  };
  return { in3D, setIn3D, cam, setCam, look: houndLookOf(kennel) };
}

// Follow · Plate · Side, over the 3D ballpark.
export function CamPills({ cam, onChange, style }: { cam: ParkCam; onChange: (c: ParkCam) => void; style?: object }) {
  return (
    <View style={[styles.row, style]} accessibilityRole="radiogroup" accessibilityLabel="Camera after contact">
      {CAMS.map((c) => {
        const on = c.id === cam;
        return (
          <Pressable
            key={c.id}
            onPress={() => onChange(c.id)}
            hitSlop={4}
            style={[styles.pill, on && styles.pillOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.text, on && styles.textOn]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(8,14,28,0.72)' },
  pillOn: { backgroundColor: '#ffffff' },
  text: { fontFamily: font.headingSemibold, fontSize: 11.5, color: '#ffffff' },
  textOn: { color: '#0b1529' },
});
