import React, { useEffect, useRef } from 'react';
import { PixelRatio, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import type { SceneOpts } from './trackScene';
import { buildVideoScene } from './videoScene';
import { countAlpha, countClock, countDistance, endAlpha, VIDEO_FPS, VIDEO_FRAMES, VIDEO_H, VIDEO_W } from './videoTimeline';
import { frameJson, houndVideo, type VideoText } from './houndVideo';
import { COUNT_AT } from './VideoOverlay';

// Makes the workout share video (Steve, Dec 2026, for 1.4.1; iPhone first):
// draws each of its frames with three.js out of sight, saves it as a JPEG and
// hands it to the encoder with the layers and the counting numbers to draw on
// it. Loaded by a lazy require behind HAS_3D and the encoder being there.

export interface TrackVideo3DProps {
  opts: SceneOpts;
  // The see-through layers (PNG files at 720 x 1280): always on, and the end.
  base: string;
  end: string;
  // The run's distance in the person's unit, its label ("MILES") and seconds.
  total: number;
  unitLabel: string;
  seconds: number;
  // Rows of numbers under the end layer's distance (0 to 2), which move it.
  statRows: number;
  cancelled: React.MutableRefObject<boolean>;
  onProgress: (k: number) => void;
  // The MP4's file uri, or null with why.
  onDone: (uri: string | null, error?: string) => void;
}

const fade = (t: number) => Math.min(1, Math.max(0, (t - 0.6) / 0.6));

function countTexts(p: TrackVideo3DProps, t: number): VideoText[] {
  const a = countAlpha(t) * fade(t);
  const dy = (2 - Math.max(0, Math.min(2, p.statRows))) * COUNT_AT.row;
  return [
    { text: p.unitLabel, x: COUNT_AT.x, y: COUNT_AT.label + dy, size: 26, color: '#b3a9f3', alpha: a, bold: true },
    { text: countDistance(p.total, t), x: COUNT_AT.x - 4, y: COUNT_AT.number + dy, size: 120, color: '#ffffff', alpha: a, bold: true },
    { text: countClock(p.seconds, t), x: COUNT_AT.x, y: Math.min(1230, COUNT_AT.clock + dy), size: 50, color: '#ffffff', alpha: a * 0.85 },
  ];
}

export function TrackVideo3D(props: TrackVideo3DProps) {
  const done = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const end = (uri: string | null, error?: string) => {
    if (done.current) return;
    done.current = true;
    latest.current.onDone(uri, error);
  };
  // No GL context in 8 s: this phone can't make it.
  const started = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => !started.current && end(null, "This phone couldn't draw the video."), 8000);
    return () => clearTimeout(t);
  }, []);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    started.current = true;
    const enc = houndVideo();
    if (!enc) return end(null, "This version of Hound can't make videos.");
    let renderer: THREE.WebGLRenderer | null = null;
    let v: ReturnType<typeof buildVideoScene> | null = null;
    try {
      const bw = gl.drawingBufferWidth;
      const bh = gl.drawingBufferHeight;
      const canvas = {
        width: bw,
        height: bh,
        style: {},
        addEventListener: () => {},
        removeEventListener: () => {},
        clientHeight: bh,
        getContext: () => gl,
      } as unknown as HTMLCanvasElement;
      renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
      renderer.setSize(bw, bh, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      v = buildVideoScene(props.opts, VIDEO_W, VIDEO_H);
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
      const out = new File(Paths.cache, 'hound-workout.mp4');
      await enc.start(out.uri, VIDEO_W, VIDEO_H, VIDEO_FPS);
      for (let i = 0; i < VIDEO_FRAMES; i++) {
        if (latest.current.cancelled.current) {
          enc.cancel();
          return end(null);
        }
        const t = i / VIDEO_FPS;
        v.frame(t);
        renderer.render(v.scene, v.camera);
        gl.endFrameEXP();
        const snap = await GLView.takeSnapshotAsync(gl, { format: 'jpeg', compress: 0.92 });
        if (typeof snap.uri !== 'string') throw new Error("Couldn't read a frame.");
        const p = latest.current;
        await enc.addFrame(
          snap.uri,
          frameJson(
            [
              { uri: p.base, alpha: 1 },
              { uri: p.end, alpha: endAlpha(t) },
            ],
            countTexts(p, t),
          ),
        );
        p.onProgress((i + 1) / VIDEO_FRAMES);
      }
      const uri = await enc.finish();
      end(uri);
    } catch (e) {
      try {
        enc.cancel();
      } catch {}
      end(null, e instanceof Error ? e.message : "Couldn't make the video.");
    } finally {
      v?.dispose();
      renderer?.dispose();
    }
  };

  // The drawing buffer at the video's own pixels, whatever the screen's scale.
  const ratio = PixelRatio.get();
  const w = VIDEO_W / ratio;
  const h = VIDEO_H / ratio;
  return (
    <View style={{ width: w, height: h }} pointerEvents="none">
      <GLView style={{ width: w, height: h }} onContextCreate={onContextCreate} />
    </View>
  );
}
