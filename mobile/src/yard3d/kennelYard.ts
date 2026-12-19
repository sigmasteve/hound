import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getYard } from '../kennel/yardApi';
import { getGarden, plantStage } from '../garden/garden';
import { localDayKey } from '../water/water';
import type { GardenPlot3D } from './garden3d';

// The Kennel's house and garden for Today's yard (Steve, Dec 2026: "Let's do
// users dog and house at a minimum. If it's not hard, maybe the garden if they
// have one"). Read when Today comes into view, so a house bought or a seed
// planted in the Kennel is in the yard on the way back. Either read failing
// leaves what was there (the Hound House, no garden at first).

export function useKennelYard(): { house: string | null; garden: (GardenPlot3D | null)[] | null } {
  const [house, setHouse] = useState<string | null>(null);
  const [garden, setGarden] = useState<(GardenPlot3D | null)[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getYard()
        .then((y) => live && setHouse(y.spots.house ?? null))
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
  return { house, garden };
}
