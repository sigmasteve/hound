import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import * as THREE from "three";
import { YardWorld, type YardFacts } from "../yard3d/yardWorld";

// A still of your 3D yard for the year card (Steve, Dec 2026: "options to share
// ... the 3D Hound, and a picture of our Yard (2D/3D)"; SP1-SP4 on the design
// canvas). The share picture is taken with react-native-view-shot, which can't
// see a GL view, so this draws the yard once, out of sight, and hands back a
// PNG (expo-gl's snapshot, in every 1.3.0 build) for the card to show as an
// image. Loaded by a lazy require behind HAS_3D.
//
// Only your own things are in it (Steve: "I like the yard picture showing only
// individual things"): your house, garden, bowl and hound, by day. No Move
// Board place, friend's dog, rivalry flag, Global prop, gift or labels: the
// facts that draw them are left out, and labels are never part of the world.

export type StillKind = "yard" | "hound";

export interface YardStill3DProps {
  kind: StillKind;
  // Points; the snapshot is taken at the GL view's own pixels.
  w: number;
  h: number;
  facts: Pick<YardFacts, "name" | "look" | "outfit" | "house" | "garden">;
  onDone: (uri: string | null) => void;
}

// The yard from the lawn's front right, the house, garden and hound in view;
// Alfie close, the house behind him.
const CAMS: Record<
  StillKind,
  { pos: [number, number, number]; look: [number, number, number]; fov: number }
> = {
  yard: { pos: [2, 6, 20], look: [-3, 3, 0], fov: 42 },
  hound: { pos: [1.2, 3.6, 19], look: [-2.2, 2.1, 5], fov: 24 },
};

export function YardStill3D({ kind, w, h, facts, onDone }: YardStill3DProps) {
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const world = useRef<YardWorld | null>(null);
  useEffect(
    () => () => {
      world.current?.dispose();
      world.current = null;
    },
    [],
  );
  // A phone that never gets a context (or never answers) shows no 3D choice.
  useEffect(() => {
    const t = setTimeout(() => {
      if (!done.current) {
        done.current = true;
        finish.current(null);
      }
    }, 8000);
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
      });
      renderer.setSize(bw, bh, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 200);
      const wd = new YardWorld();
      world.current = wd;
      wd.setFacts({
        ...facts,
        place: null,
        people: null,
        pennant: null,
        turns: 0,
        pair: false,
        train: false,
        heart: null,
        water: 0.6,
        team: null,
        time: "day",
        life: null,
        stick: null,
        pile: null,
        toys: null,
        gift: null,
        paper: null,
        global: null,
      });
      // Let the world settle (the camera, the hound at its spot), then frame it.
      for (let i = 0; i < 60; i++) wd.step(1 / 30, camera, w, h);
      const c = CAMS[kind];
      camera.position.set(...c.pos);
      camera.lookAt(...c.look);
      camera.fov = c.fov;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(wd.sky);
      scene.add(wd.root);
      renderer.render(scene, camera);
      gl.endFrameEXP();
      const snap = await GLView.takeSnapshotAsync(gl, { format: "png" });
      scene.remove(wd.root);
      renderer.dispose();
      if (!done.current) {
        done.current = true;
        finish.current(typeof snap.uri === "string" ? snap.uri : null);
      }
    } catch {
      if (!done.current) {
        done.current = true;
        finish.current(null);
      }
    }
  };

  return (
    <View style={{ width: w, height: h }} pointerEvents="none">
      <GLView
        style={{ width: w, height: h }}
        onContextCreate={onContextCreate}
      />
    </View>
  );
}
