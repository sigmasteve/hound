import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import { buildScene, type SceneOpts } from './trackScene';
import { disposeTree } from '../three/hound3d';

// One picture for the workout share card, drawn once out of sight and handed
// back as a PNG (react-native-view-shot can't see a GL view; the year card's
// YardStill3D does the same). Loaded by a lazy require behind HAS_3D. The
// sticker and the hound alone are drawn on a see-through background.

export interface TrackStill3DProps {
  opts: SceneOpts;
  // Points; the snapshot is taken at the GL view's own pixels.
  w: number;
  h: number;
  onDone: (uri: string | null) => void;
}

export function TrackStill3D({ opts, w, h, onDone }: TrackStill3DProps) {
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const end = (uri: string | null) => {
    if (done.current) return;
    done.current = true;
    finish.current(uri);
  };
  // A phone that never gets a context (or never answers) offers no 3D picture.
  useEffect(() => {
    const t = setTimeout(() => end(null), 8000);
    return () => clearTimeout(t);
  }, []);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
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
      const renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl as unknown as WebGL2RenderingContext,
        antialias: true,
        alpha: true,
        premultipliedAlpha: false,
      });
      renderer.setSize(bw, bh, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      // The camera takes the buffer's own shape, so nothing is stretched or cut.
      const { scene, camera, clear } = buildScene(opts, bw, bh);
      renderer.setClearColor(0x000000, clear ? 0 : 1);
      renderer.render(scene, camera);
      gl.endFrameEXP();
      const snap = await GLView.takeSnapshotAsync(gl, { format: 'png' });
      disposeTree(scene);
      renderer.dispose();
      end(typeof snap.uri === 'string' ? snap.uri : null);
    } catch {
      end(null);
    }
  };

  return (
    <View style={{ width: w, height: h }} pointerEvents="none">
      <GLView style={{ width: w, height: h }} onContextCreate={onContextCreate} />
    </View>
  );
}
