import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { endSpeed, type SwipePt } from '../shootout/shoot3d';
import { feetOf, type HorseSpot } from '../challenges/horseLive';

// H-O-R-S-E in 3D: shoot with the meter or a swipe (Steve, Dec 2026: "swipe
// to shoot as the camera moves around the court ... like baseball swing,
// keep the meter as well"), kept on the phone like Baseball's "Swing with";
// the meter is the default there too. A swipe gives the same number the
// meter does (0 short .. 0.5 on target .. 1 long), so the server, the green
// and the call are the same either way. Pure but for the switch.

export type ShootWith = 'meter' | 'swipe';
const KEY = 'hound.horse.shootwith';

export function useShootWith(): [ShootWith, (m: ShootWith) => void] {
  const [mode, setMode] = useState<ShootWith>('meter');
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY)
      .then((v) => live && (v === 'swipe' || v === 'meter') && setMode(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const pick = useCallback((m: ShootWith) => {
    setMode(m);
    AsyncStorage.setItem(KEY, m).catch(() => {});
  }, []);
  return [mode, pick];
}

// The flick a shot wants (px per ms at the end of the swipe): a firm flick
// for a jumper, harder from farther out (1.25 at the rim, 2 from 50 ft).
export function flickFor(spot: HorseSpot): number {
  return 1.25 + Math.min(60, feetOf(spot)) * 0.015;
}

// A swipe up from the shooter as the meter's mark, or null when it isn't one
// (too short, or not up). How hard it ends sets how deep: 0.33 of the bar a
// px/ms off the flick the shot wants, and drifting off straight up adds to
// the miss (up to a quarter of the bar at 40 degrees).
export function swipeToMark(pts: SwipePt[], spot: HorseSpot, h: number): number | null {
  if (pts.length < 3) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dy > -h * 0.08) return null;
  let m = 0.5 + (endSpeed(pts) - flickFor(spot)) * 0.33;
  const drift = Math.abs(Math.atan2(dx, -dy));
  const off = drift > 0.1 ? Math.min(0.25, ((drift - 0.1) / 0.6) * 0.25) : 0;
  const dir = Math.abs(m - 0.5) < 1e-6 ? (dx >= 0 ? 1 : -1) : Math.sign(m - 0.5);
  m = 0.5 + dir * (Math.abs(m - 0.5) + off);
  return Math.max(0.02, Math.min(0.98, m));
}

// "Shoot with: Meter | Swipe" (3D only: the swipe is read on the 3D court).
// onCourt: drawn over the court's corner (Steve, Dec 2026: the options had
// no room under the court), on a dark pill so it reads over the picture.
export function ShootWithSwitch({ mode, onChange, disabled, onCourt }: { mode: ShootWith; onChange: (m: ShootWith) => void; disabled?: boolean; onCourt?: boolean }) {
  return (
    <View style={[styles.row, onCourt && styles.court, disabled && { opacity: 0.5 }]}>
      <Text style={[styles.label, onCourt && { color: '#d6dbe8' }]}>Shoot with</Text>
      {(['meter', 'swipe'] as const).map((m) => {
        const on = mode === m;
        return (
          <Pressable
            key={m}
            onPress={() => !disabled && onChange(m)}
            disabled={disabled}
            style={[styles.pill, on && styles.pillOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.text, on && styles.textOn]}>{m === 'meter' ? 'Meter' : 'Swipe'}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center' },
  court: { backgroundColor: 'rgba(15,17,28,0.82)', borderRadius: 999, paddingLeft: 10, paddingRight: 3, paddingVertical: 3 },
  label: { fontFamily: font.headingSemibold, fontSize: 12, color: '#8a92a6' },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(138,146,166,0.5)' },
  pillOn: { backgroundColor: '#f08a24', borderColor: '#f08a24' },
  text: { fontFamily: font.headingSemibold, fontSize: 12, color: '#8a92a6' },
  textOn: { color: '#ffffff' },
});
