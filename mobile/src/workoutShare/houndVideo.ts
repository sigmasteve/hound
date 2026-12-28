import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { HAS_3D } from '../health/nativeBuild';

// The workout share video's encoder (Steve, Dec 2026: "I want the video in
// 1.4.1"; iPhone only to start: "for video round 1, only iphones"). A local
// Expo module, modules/hound-video (AVFoundation's AVAssetWriter), that turns
// the 3D frames and the numbers drawn over them into an H.264 MP4.
//
// Builds before the one that carries it (1.4.1 build 19 and older) get the
// same updates, so the module itself decides, never the version: no module,
// no Video button. Android and the web never have it yet.

interface HoundVideoNative {
  start(path: string, width: number, height: number, fps: number): Promise<void>;
  // A frame's picture (a file), with the overlay layers and texts as JSON.
  addFrame(frameUri: string, json: string): Promise<void>;
  finish(): Promise<string>;
  cancel(): void;
}

let native: HoundVideoNative | null | undefined;

export function houndVideo(): HoundVideoNative | null {
  if (native !== undefined) return native;
  native = null;
  if (Platform.OS === 'ios' && HAS_3D) {
    try {
      native = requireOptionalNativeModule<HoundVideoNative>('HoundVideo');
    } catch {
      native = null;
    }
  }
  return native;
}

export const canMakeVideo = () => houndVideo() != null;

// Drawn over each frame, in the video's own pixels; y is the text's baseline.
export interface VideoLayer {
  uri: string;
  alpha: number;
}
export interface VideoText {
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  alpha: number;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
}
export const frameJson = (layers: VideoLayer[], texts: VideoText[]) => JSON.stringify({ layers: layers.filter((l) => l.alpha > 0.004), texts: texts.filter((t) => t.alpha > 0.004) });
