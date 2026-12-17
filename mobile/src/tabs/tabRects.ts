import { useEffect, useState } from 'react';
import type { MainTab } from '../navigation/types';

// Where each tab sits in the window, measured by the tab bar, so a tour can
// point at one (the five tabs' What's new, TabsTour.tsx). Keyed 'tab:<id>',
// the keys the tour's steps use.
export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
let rects: Record<string, WindowRect> = {};
const listeners = new Set<(r: Record<string, WindowRect>) => void>();

export function setTabRect(tab: MainTab, r: WindowRect): void {
  const key = `tab:${tab}`;
  const o = rects[key];
  if (o && o.x === r.x && o.y === r.y && o.w === r.w && o.h === r.h) return;
  rects = { ...rects, [key]: r };
  listeners.forEach((f) => f(rects));
}

export function useTabRects(): Record<string, WindowRect> {
  const [r, setR] = useState(rects);
  useEffect(() => {
    listeners.add(setR);
    setR(rects);
    return () => {
      listeners.delete(setR);
    };
  }, []);
  return r;
}
