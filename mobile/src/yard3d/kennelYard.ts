import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getYard, type Yard } from '../kennel/yardApi';
import { getGarden, plantStage } from '../garden/garden';
import { localDayKey } from '../water/water';
import type { GardenPlot3D } from './garden3d';

// The Kennel's house and garden for Today's yard (Steve, Dec 2026: "Let's do
// users dog and house at a minimum. If it's not hard, maybe the garden if they
// have one"). Read when Today comes into view, so a house bought or a seed
// planted in the Kennel is in the yard on the way back. Either read failing
// leaves what was there (the Hound House, no garden at first).

export function useKennelYard(): { house: string | null; garden: (GardenPlot3D | null)[] | null; yard: Yard | null } {
  const [house, setHouse] = useState<string | null>(null);
  // The whole yard, for the 2D yard (0447), drawn from the Kennel's art.
  const [yard, setYard] = useState<Yard | null>(null);
  const [garden, setGarden] = useState<(GardenPlot3D | null)[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getYard()
        .then((y) => {
          if (!live) return;
          setHouse(y.spots.house ?? null);
          setYard((old) => (JSON.stringify(old) === JSON.stringify(y) ? old : y));
        })
        .catch(() => {});
      getGarden(localDayKey())
        .then((g) => {
          if (!live) return;
          const plots = g.plots.map((p) => (p ? { seedId: p.seedId, stage: plantStage(p) } : null));
          setGarden((old) => (JSON.stringify(old) === JSON.stringify(plots) ? old : plots));
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );
  return { house, garden, yard };
}
