import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getYard, type Yard } from '../kennel/yardApi';
import { getGarden, plantStage } from '../garden/garden';
import { localDayKey } from '../water/water';
import type { GardenPlot3D } from './garden3d';
import { useAuth } from '../auth/AuthContext';
import { rememberGarden, rememberYard, useYardMemory } from './yardMemory';

// The Kennel's house and garden for Today's yard (Steve, Dec 2026: "Let's do
// users dog and house at a minimum. If it's not hard, maybe the garden if they
// have one"). Read when Today comes into view, so a house bought or a seed
// planted in the Kennel is in the yard on the way back. Either read failing
// leaves what was there. Until the first read lands, the copy this phone kept
// from last time (yardMemory.ts), so the house is there from the first frame;
// `known` says there's a house to draw (the copy, the read, or the read failed).

export function useKennelYard(): { house: string | null; garden: (GardenPlot3D | null)[] | null; yard: Yard | null; known: boolean } {
  const userId = useAuth().user?.id ?? null;
  const { memory, loaded } = useYardMemory(userId);
  const [read, setRead] = useState(false);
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
          setRead(true);
          if (userId) rememberYard(userId, y);
        })
        .catch(() => {
          if (live) setRead(true);
        });
      getGarden(localDayKey())
        .then((g) => {
          if (!live) return;
          const plots = g.plots.map((p) => (p ? { seedId: p.seedId, stage: plantStage(p) } : null));
          setGarden((old) => (JSON.stringify(old) === JSON.stringify(plots) ? old : plots));
          if (userId) rememberGarden(userId, plots);
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [userId]),
  );
  // The live read wins once it's in; before it, last time's copy.
  const y = yard ?? memory.yard;
  return {
    house: yard ? house : (memory.yard?.spots.house ?? null),
    garden: garden ?? memory.garden,
    yard: y,
    known: read || (loaded && !!memory.yard),
  };
}
