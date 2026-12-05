import React, { Component, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';
import { clearLastCrash, lastCrash, noteStep, unfinishedStep } from '../diagnostics/lastCrash';

// The 3D check (1.3.0, issue #494), in three steps so a failure says
// where (Dec 2026: the one-step check closed the app on TestFlight):
//   1. expo-gl alone: clear the screen purple.
//   2. three.js alone: a renderer and a spinning cube on that context.
//   3. React Three Fiber: the same cube through <Canvas>.
// Each step catches its own errors and shows them; each notes itself
// first (diagnostics/lastCrash.ts), so if the app closes, the next open
// says which step it was on. Admin → Overview → Status → 1.3.0 checks.
// Loaded only when HAS_3D (navigation/RootNavigator.tsx).

type Step = 'gl' | 'three' | 'r3f';
const STEPS: { id: Step; name: string }[] = [
  { id: 'gl', name: '1. expo-gl' },
  { id: 'three', name: '2. three.js' },
  { id: 'r3f', name: '3. React Three Fiber' },
];
const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

export function GLCheckScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const [step, setStep] = useState<Step | null>(null);
  const [results, setResults] = useState<Partial<Record<Step, string>>>({});
  const [before] = useState(() => ({ crash: lastCrash(), step: unfinishedStep() }));
  const report = (s: Step, text: string, done = true) => {
    setResults((r) => ({ ...r, [s]: text }));
    if (done) noteStep(null);
  };
  const start = (s: Step) => {
    noteStep(`3D check, step ${STEPS.find((x) => x.id === s)?.name}`);
    setResults((r) => ({ ...r, [s]: 'Running…' }));
    setStep(s);
  };
  const dim = withAlpha(colors.text, 0.65);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <BackRow label="← Admin" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>3D check</Text>
        {(before.crash || before.step) && (
          <View style={[styles.card, { backgroundColor: withAlpha(colors.amber, 0.14) }]}>
            <Text style={[styles.strong, { color: colors.text }]}>Last time Hound closed unexpectedly</Text>
            {before.step && <Text style={[styles.mono, { color: colors.text }]}>It was on: {before.step}{before.crash ? '' : ' (no JavaScript error was caught, so it was the native side)'}</Text>}
            {before.crash && (
              <Text selectable style={[styles.mono, { color: colors.text }]}>
                {before.crash}
              </Text>
            )}
            <Pressable
              onPress={() => {
                clearLastCrash();
                noteStep(null);
              }}
              style={styles.link}
              accessibilityRole="button"
            >
              <Text style={{ color: colors.accentActive }}>Clear it</Text>
            </Pressable>
          </View>
        )}
        <Text style={[styles.small, { color: dim }]}>Run each step in order. A step that fails shows why here instead of closing Hound.</Text>
        {STEPS.map((s) => (
          <View key={s.id} style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.row}>
              <Text style={[styles.strong, { color: colors.text, flex: 1 }]}>{s.name}</Text>
              <Pressable onPress={() => start(s.id)} style={[styles.btn, { backgroundColor: colors.accent }]} accessibilityRole="button">
                <Text style={styles.btnText}>{step === s.id ? 'Again' : 'Run'}</Text>
              </Pressable>
            </View>
            {results[s.id] && (
              <Text selectable style={[styles.mono, { color: colors.text }]}>
                {results[s.id]}
              </Text>
            )}
          </View>
        ))}
        <View style={[styles.stage, { backgroundColor: withAlpha(colors.text, 0.06) }]}>
          {step === 'gl' && <GlOnly key={`gl${results.gl}`} onResult={(t) => report('gl', t)} />}
          {step === 'three' && <ThreeOnly onResult={(t, done) => report('three', t, done)} />}
          {step === 'r3f' && (
            <Catch onError={(e) => report('r3f', `Failed: ${errText(e)}`)}>
              <R3fCube onResult={(t, done) => report('r3f', t, done)} />
            </Catch>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// 1. expo-gl on its own.
function GlOnly({ onResult }: { onResult: (t: string) => void }) {
  return (
    <GLView
      style={StyleSheet.absoluteFill}
      onContextCreate={(gl: ExpoWebGLRenderingContext) => {
        try {
          gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
          gl.clearColor(0.48, 0.43, 0.88, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.endFrameEXP();
          const v = String(gl.getParameter(gl.VERSION) ?? '?');
          onResult(`Works: ${v} · WebGL 2: ${(gl as unknown as { supportsWebGL2?: boolean }).supportsWebGL2 ? 'yes' : 'no'} · ${gl.drawingBufferWidth}×${gl.drawingBufferHeight}`);
        } catch (e) {
          onResult(`Failed: ${errText(e)}`);
        }
      }}
    />
  );
}

// 2. three.js on its own, on expo-gl's context.
function ThreeOnly({ onResult }: { onResult: (t: string, done?: boolean) => void }) {
  const raf = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
    },
    [],
  );
  return (
    <GLView
      style={StyleSheet.absoluteFill}
      onContextCreate={(gl: ExpoWebGLRenderingContext) => {
        try {
          const w = gl.drawingBufferWidth;
          const h = gl.drawingBufferHeight;
          const canvas = { width: w, height: h, style: {}, addEventListener: () => {}, removeEventListener: () => {}, clientHeight: h, getContext: () => gl } as unknown as HTMLCanvasElement;
          const renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: false });
          renderer.setSize(w, h, false);
          const scene = new THREE.Scene();
          const camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 100);
          camera.position.z = 4.5;
          scene.add(new THREE.AmbientLight(0xffffff, 0.6));
          const light = new THREE.DirectionalLight(0xffffff, 1.4);
          light.position.set(3, 4, 5);
          scene.add(light);
          const cube = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshStandardMaterial({ color: 0x7b6ee0 }));
          scene.add(cube);
          let frames = 0;
          const loop = () => {
            try {
              cube.rotation.x += 0.012;
              cube.rotation.y += 0.019;
              renderer.render(scene, camera);
              gl.endFrameEXP();
              frames += 1;
              if (frames === 30) onResult(`Works: three r${THREE.REVISION}, 30 frames drawn`);
              raf.current = requestAnimationFrame(loop);
            } catch (e) {
              onResult(`Failed while drawing (frame ${frames}): ${errText(e)}`);
            }
          };
          onResult('Renderer made; drawing…', false);
          loop();
        } catch (e) {
          onResult(`Failed making the renderer: ${errText(e)}`);
        }
      }}
    />
  );
}

// What React Three Fiber loads, one at a time (Dec 2026: step 3 closed the
// app with "undefined is not a function" while a module was loading). A
// module that throws while it loads is fatal in a release build (Metro's
// guard hands it to the global handler), so the handler is swapped for one
// that keeps the error while each loads, and each notes itself first.
/* eslint-disable @typescript-eslint/no-var-requires */
const R3F_PARTS: { name: string; load: () => unknown }[] = [
  { name: 'react/jsx-runtime', load: () => require('react/jsx-runtime') },
  { name: 'scheduler', load: () => require('scheduler') },
  { name: 'its-fine', load: () => require('its-fine') },
  { name: 'suspend-react', load: () => require('suspend-react') },
  { name: 'zustand/traditional', load: () => require('zustand/traditional') },
  { name: 'base64-js', load: () => require('base64-js') },
  { name: 'ieee754', load: () => require('ieee754') },
  { name: 'buffer', load: () => require('buffer') },
  { name: 'expo-asset', load: () => require('expo-asset') },
  { name: 'expo-file-system/legacy', load: () => require('expo-file-system/legacy') },
  { name: '@react-three/fiber/native', load: () => require('@react-three/fiber/native') },
];
/* eslint-enable @typescript-eslint/no-var-requires */

type Handler = (e: unknown, fatal?: boolean) => void;
function loadKeepingErrors<T>(name: string, load: () => T): T {
  noteStep(`3D check, step 3. React Three Fiber, loading ${name}`);
  const EU = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => Handler; setGlobalHandler: (h: Handler) => void } }).ErrorUtils;
  const before = EU?.getGlobalHandler();
  let caught: unknown = null;
  EU?.setGlobalHandler((e) => {
    caught = caught ?? e;
  });
  let out: T | undefined;
  try {
    out = load();
  } catch (e) {
    caught = caught ?? e;
  } finally {
    if (EU && before) EU.setGlobalHandler(before);
  }
  if (caught) throw caught;
  return out as T;
}

function R3fCube({ onResult }: { onResult: (t: string, done?: boolean) => void }) {
  const [lib, setLib] = useState<typeof import('@react-three/fiber/native') | null>(null);
  useEffect(() => {
    const loaded: string[] = [];
    for (const part of R3F_PARTS) {
      try {
        const m = loadKeepingErrors(part.name, part.load);
        loaded.push(part.name);
        onResult(`Loaded: ${loaded.join(', ')}`, false);
        if (part.name === '@react-three/fiber/native') setLib(m as typeof import('@react-three/fiber/native'));
      } catch (e) {
        const stack = e instanceof Error && e.stack ? `\n${e.stack.split('\n').slice(0, 4).join('\n')}` : '';
        onResult(`Failed loading ${part.name}: ${errText(e)}${stack}\nLoaded before it: ${loaded.join(', ') || 'nothing'}`);
        return;
      }
    }
    noteStep('3D check, step 3. React Three Fiber, drawing');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!lib) return null;
  return <R3fScene lib={lib} onResult={onResult} />;
}

function R3fScene({ lib, onResult }: { lib: typeof import('@react-three/fiber/native'); onResult: (t: string, done?: boolean) => void }) {
  const { Canvas, useFrame } = lib;
  function Cube() {
    const ref = useRef<THREE.Mesh>(null);
    const frames = useRef(0);
    useFrame((_, dt) => {
      try {
        if (!ref.current) return;
        ref.current.rotation.x += dt * 0.7;
        ref.current.rotation.y += dt * 1.1;
        frames.current += 1;
        if (frames.current === 30) onResult('Works: 30 frames drawn through React Three Fiber');
      } catch (e) {
        onResult(`Failed in a frame: ${errText(e)}`);
      }
    });
    return (
      <mesh ref={ref}>
        <boxGeometry args={[1.6, 1.6, 1.6]} />
        <meshStandardMaterial color="#7b6ee0" />
      </mesh>
    );
  }
  return (
    <Canvas gl={{ antialias: false }} camera={{ position: [0, 0, 4.5], fov: 50 }} onCreated={() => onResult('Canvas made; drawing…', false)}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <Cube />
    </Canvas>
  );
}

class Catch extends Component<{ onError: (e: unknown) => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    this.props.onError(e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16 },
  scroll: { gap: 10, paddingBottom: 30 },
  title: { fontSize: 22, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 20 },
  strong: { fontSize: 15, fontWeight: '700' },
  mono: { fontSize: 12.5, lineHeight: 18 },
  card: { borderRadius: 14, padding: 12, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btn: { minHeight: 40, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
  link: { minHeight: 36, justifyContent: 'center' },
  stage: { height: 300, borderRadius: 18, overflow: 'hidden' },
});
