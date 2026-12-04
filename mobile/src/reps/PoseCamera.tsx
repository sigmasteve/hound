import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Camera, useCameraDevice, useCameraPermission, useFrameOutput, type Frame } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';
import type { TensorflowModel } from 'react-native-fast-tflite';
import { Text } from '../components/Text';

// The camera for counting reps (0317; 1.3.0 builds only, loaded through a
// require behind HAS_POSE): VisionCamera 5's frame processor shrinks each
// frame to MoveNet's 192 × 192 (letterboxed, so angles stay true), runs the
// model on the phone, and hands back 17 points ([y, x, score] each, 0..1 of
// the frame). Nothing is recorded or sent. Draws your pose over the camera.

const S = 192;
const BONES: [number, number][] = [
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 6],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

export function PoseCamera({
  model,
  onPose,
  onDenied,
}: {
  model: TensorflowModel;
  onPose: (kp: number[]) => void;
  onDenied: () => void;
}) {
  const permission = useCameraPermission();
  const device = useCameraDevice('front');
  const [pose, setPose] = useState<{ kp: number[]; w: number; h: number } | null>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const isFloat = model.inputs[0]?.dataType === 'float32';

  // Stable, so the frame processor isn't re-installed on every render
  // (VisionCamera swaps it whenever onFrame changes).
  const onPoseRef = useRef(onPose);
  onPoseRef.current = onPose;
  const report = useCallback((kp: number[], w: number, h: number) => {
    setPose({ kp, w, h });
    onPoseRef.current(kp);
  }, []);

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      try {
        const w = frame.width;
        const h = frame.height;
        const scale = S / Math.max(w, h);
        const padX = (S - w * scale) / 2;
        const padY = (S - h * scale) / 2;
        const input = isFloat ? new Float32Array(S * S * 3) : new Uint8Array(S * S * 3);
        // BGRA (one plane), or YUV's luma plane as grey.
        let buf: Uint8Array;
        let bpr: number;
        let grey = false;
        if (frame.isPlanar) {
          const plane = frame.getPlanes()[0];
          buf = new Uint8Array(plane.getPixelBuffer());
          bpr = plane.bytesPerRow;
          grey = true;
        } else {
          buf = new Uint8Array(frame.getPixelBuffer());
          bpr = frame.bytesPerRow;
          grey = bpr < w * 4;
        }
        for (let y = 0; y < S; y++) {
          const sy = Math.floor((y - padY) / scale);
          if (sy < 0 || sy >= h) continue;
          const row = sy * bpr;
          for (let x = 0; x < S; x++) {
            const sx = Math.floor((x - padX) / scale);
            if (sx < 0 || sx >= w) continue;
            const o = (y * S + x) * 3;
            if (grey) {
              const v = buf[row + sx];
              input[o] = v;
              input[o + 1] = v;
              input[o + 2] = v;
            } else {
              const i = row + sx * 4;
              input[o] = buf[i + 2];
              input[o + 1] = buf[i + 1];
              input[o + 2] = buf[i];
            }
          }
        }
        const out = model.runSync([input.buffer as ArrayBuffer]);
        const raw = new Float32Array(out[0]);
        const kp: number[] = [];
        for (let k = 0; k < 17; k++) {
          kp.push((raw[k * 3] * S - padY) / (h * scale), (raw[k * 3 + 1] * S - padX) / (w * scale), raw[k * 3 + 2]);
        }
        scheduleOnRN(report, kp, w, h);
      } finally {
        frame.dispose();
      }
    },
    [model, isFloat, report],
  );
  const output = useFrameOutput({
    targetResolution: { width: 480, height: 640 },
    pixelFormat: 'rgb',
    enablePhysicalBufferRotation: true,
    onFrame,
    // Busy frames are skipped on purpose (the model takes a few ms).
    onFrameDropped: () => {},
  });

  // Where a frame point lands on the screen: the camera fills the view
  // (cover), mirrored as the front camera shows you.
  const map = useMemo(() => {
    if (!pose || !view.w) return null;
    const s = Math.max(view.w / pose.w, view.h / pose.h);
    const ox = (view.w - pose.w * s) / 2;
    const oy = (view.h - pose.h * s) / 2;
    return (y: number, x: number) => ({ X: view.w - (ox + x * pose.w * s), Y: oy + y * pose.h * s });
  }, [pose, view]);

  if (!permission.hasPermission) {
    return (
      <View style={styles.center}>
        <Pressable
          onPress={() => permission.requestPermission().then((ok) => !ok && onDenied())}
          style={styles.ask}
          accessibilityRole="button"
        >
          <Text style={styles.askText}>Allow the camera to count</Text>
        </Pressable>
        <Text style={styles.note}>It counts on your phone. No video is saved or sent.</Text>
      </View>
    );
  }
  if (!device) {
    return (
      <View style={styles.center}>
        <Text style={styles.note}>No front camera found.</Text>
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e: LayoutChangeEvent) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Camera style={StyleSheet.absoluteFill} device={device} isActive outputs={[output]} resizeMode="cover" />
      {map && pose && (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {BONES.map(([a, b]) => {
            if (pose.kp[a * 3 + 2] < 0.3 || pose.kp[b * 3 + 2] < 0.3) return null;
            const p = map(pose.kp[a * 3], pose.kp[a * 3 + 1]);
            const q = map(pose.kp[b * 3], pose.kp[b * 3 + 1]);
            return <Line key={`${a}-${b}`} x1={p.X} y1={p.Y} x2={q.X} y2={q.Y} stroke="#b9f2d4" strokeWidth={3} strokeLinecap="round" />;
          })}
          {Array.from({ length: 17 }, (_, k) => k)
            .filter((k) => k >= 5 && pose.kp[k * 3 + 2] >= 0.3)
            .map((k) => {
              const p = map(pose.kp[k * 3], pose.kp[k * 3 + 1]);
              return <Circle key={k} cx={p.X} cy={p.Y} r={6} fill="#fff" stroke="#2f9e6a" strokeWidth={2.5} />;
            })}
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  ask: { minHeight: 48, paddingHorizontal: 18, borderRadius: 14, backgroundColor: '#7b6ee0', alignItems: 'center', justifyContent: 'center' },
  askText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  note: { color: '#e6e4f0', fontSize: 14, textAlign: 'center' },
});
