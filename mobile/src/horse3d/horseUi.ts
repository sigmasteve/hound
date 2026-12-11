import type React from 'react';
import { HAS_3D } from '../health/nativeBuild';
import type { Horse3DProps } from './Horse3D';

// H-O-R-S-E's 3D view, loaded only behind HAS_3D (1.3.0) and only when asked
// for, so three never loads on a 1.2.0 phone.
let Court3D: React.ComponentType<Horse3DProps> | null = null;
export function horse3D(): React.ComponentType<Horse3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Court3D) Court3D = require('./Horse3D').Horse3D as React.ComponentType<Horse3DProps>;
  } catch {
    return null;
  }
  return Court3D;
}
