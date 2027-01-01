import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { ImageSquareIcon } from 'phosphor-react-native';
import { color as C, font, withAlpha } from '../theme/tokens';
import { HoundArt } from '../kennel/HoundArt';
import type { Kennel } from '../kennel/kennelApi';
import { YardScene, type YardHound } from '../kennel/YardArt';
import { getYard, type Yard } from '../kennel/yardApi';
import { getGarden, plantStage } from '../garden/garden';
import { localDayKey } from '../water/water';
import { HAS_3D } from '../health/nativeBuild';
import { useAuth } from '../auth/AuthContext';
import { useTodayView } from '../yard3d/todayView';
import { outfitOf } from '../yard3d/outfit';
import { houndLookOf } from '../fetchTrail/houndLook';
import type { GardenPlot3D } from '../yard3d/garden3d';
import type { YardStill3DProps } from '../yearRecap/YardStill3D';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';

// A share card's picture (Steve, Dec 2026; SP1-SP4 on the design canvas, then
// "Yes" to the same choices on every milestone card): Yard 3D, Yard, your hound,
// your hound 3D, in his order. The yard shows only your own things (Steve: "I
// like the yard picture showing only individual things"): your house, garden,
// trophies, bowl and hound, by day. Never the Move Board's place, a friend's dog
// or their pawprints, the rivalry flag or a Global. The year card and the share
// sheet both use this.

// 'stats' (Jan 2027; Steve: "a default one to be with the details of the
// activity, without a picture of the Yard or Hound") comes first and is where
// every sheet opens, every time (Steve: "Open on stats"): share/StatsCard.
// 'card' is a card's own picture (a game's court, a podium, last week's hound)
// for cards that don't take the yard.
export type CardPicture = 'stats' | 'yard3d' | 'yard2d' | 'hound' | 'hound3d' | 'card';
const HOUND_PICTURES: CardPicture[] = ['yard3d', 'yard2d', 'hound', 'hound3d'];
export const PIC_W = 304;
export const PIC_H = 190;
const PICS_GAP = 8;

// The 3D stills, loaded only on a 3D build (three is a lazy require).
let Still3D: React.ComponentType<YardStill3DProps> | null = null;

function houndOf(k: Kennel): YardHound {
  return {
    name: k.name,
    rank: rankForLevel(levelProgressForXp(k.xpTotal).level).id,
    mood: 'happy',
    neckId: k.neckId,
    headId: k.headId,
    faceId: k.faceId,
    coatId: k.coatId,
    breedId: k.breedId,
    bodyId: k.bodyId,
    feetId: k.feetId,
    ears: k.ears,
    tail: k.tail,
    markings: k.markings,
  };
}

function Hound2D({ k, size }: { k: Kennel; size: number }) {
  return (
    <HoundArt
      rank={rankForLevel(levelProgressForXp(k.xpTotal).level).id}
      mood="happy"
      neckId={k.neckId}
      headId={k.headId}
      faceId={k.faceId}
      coatId={k.coatId}
      ears={k.ears}
      tail={k.tail}
      markings={k.markings}
      breedId={k.breedId}
      bodyId={k.bodyId}
      feetId={k.feetId}
      size={size}
      animate={false}
    />
  );
}

export interface CardPictureState {
  shown: CardPicture;
  // In place of the card's hound; undefined for the hound itself (the card draws it).
  hero: React.ReactNode | undefined;
  // The row of choices, or null while only the hound can go on.
  picker: React.ReactNode;
  // The 3D stills being drawn out of sight: render it anywhere on the screen.
  offstage: React.ReactNode;
}

export function useCardPicture({
  kennel,
  active,
  thumbW = 72,
  thumbH = 48,
  tint = { text: C.text, accent: C.accent300 },
  stats = false,
  own = false,
}: {
  kennel: Kennel | null;
  // Start drawing the 3D stills (once the card is on screen).
  active: boolean;
  thumbW?: number;
  thumbH?: number;
  // The picker's colours: the year recap is always dark, the share sheet follows the theme.
  tint?: { text: string; accent: string };
  // Offer the Stats picture first, and open on it.
  stats?: boolean;
  // The card has a picture of its own instead of the yard and hound choices.
  own?: boolean;
}): CardPictureState {
  const { user } = useAuth();
  const todayView = useTodayView(user?.id);
  const [yard, setYard] = useState<Yard | null>(null);
  const [garden, setGarden] = useState<(GardenPlot3D | null)[] | null>(null);
  // Each 3D still: undefined while it's drawn, null if this phone couldn't.
  const [stills, setStills] = useState<{ yard3d?: string | null; hound3d?: string | null }>(HAS_3D ? {} : { yard3d: null, hound3d: null });
  const [pic, setPic] = useState<CardPicture | null>(null);
  // The yard and garden reads answered (either way), so a still has your house.
  const [tried, setTried] = useState(0);
  // The row's real width: five tiles at thumbW don't fit a narrow sheet, and a
  // fixed size drew them over each other (Steve's phone, Jan 2027).
  const [rowW, setRowW] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getYard()
      .then((y) => !cancelled && setYard(y))
      .catch(() => {})
      .finally(() => !cancelled && setTried((n) => n + 1));
    getGarden(localDayKey())
      .then((g) => !cancelled && setGarden(g.plots.map((x) => (x ? { seedId: x.seedId, stage: plantStage(x) } : null))))
      .catch(() => {})
      .finally(() => !cancelled && setTried((n) => n + 1));
    return () => {
      cancelled = true;
    };
  }, []);

  // What can go on the card: the 3D ones once drawn (and not on a phone that
  // couldn't), the yard once it's read.
  const ready = (k: CardPicture): boolean | 'drawing' => {
    if (k === 'hound' || k === 'stats' || k === 'card') return true;
    if (k === 'yard2d') return !!yard && !!kennel;
    const st = stills[k];
    return st === undefined ? (kennel ? 'drawing' : false) : !!st;
  };
  const pictures: CardPicture[] = [...(stats ? (['stats'] as const) : []), ...(own ? (['card'] as const) : HOUND_PICTURES)];
  const offered = pictures.filter((k) => ready(k) !== false);
  // It starts on Stats; without it, on the one that matches your Today: the
  // yard as you see it, else your hound.
  const fallback: CardPicture = own ? 'card' : 'hound';
  const preferred: CardPicture = stats ? 'stats' : own ? 'card' : todayView.view === 'yard' ? (todayView.look === '2d' ? 'yard2d' : 'yard3d') : 'hound';
  const shown: CardPicture = pic && pictures.includes(pic) && ready(pic) === true ? pic : ready(preferred) === true ? preferred : fallback;

  // Your own yard only: no visitors, their pawprints or a friend over.
  const ownYard = yard ? { ...yard, visitors: [], guest: null, pawprints: 0, mine: null } : null;
  const yard2d = (w: number, h: number) =>
    ownYard && kennel ? (
      // pointerEvents none: the Kennel's scene answers taps itself (the hound's
      // "Again! Again!"), which took the tap meant for the picture's button.
      <View pointerEvents="none" style={{ width: w, height: h, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: w > 100 ? 16 : 10 }}>
        <YardScene yard={ownYard} hound={houndOf(kennel)} width={w} animate={false} time="day" season={null} garden={garden} />
      </View>
    ) : null;

  const hero =
    shown === 'yard2d' ? (
      yard2d(PIC_W, PIC_H)
    ) : shown === 'yard3d' || shown === 'hound3d' ? (
      <Image source={{ uri: stills[shown]! }} style={styles.pic} accessibilityLabel={shown === 'yard3d' ? 'Your yard in 3D' : 'Your hound in 3D'} />
    ) : undefined;

  const drawing = HAS_3D && active && !own && !!kennel && tried >= 2 && (stills.yard3d === undefined || stills.hound3d === undefined);
  if (drawing && !Still3D) Still3D = require('../yearRecap/YardStill3D').YardStill3D as React.ComponentType<YardStill3DProps>;
  const StillView = Still3D;
  const offstage =
    drawing && StillView && kennel ? (
      <View style={styles.offstage} pointerEvents="none">
        {(['yard3d', 'hound3d'] as const)
          .filter((k) => stills[k] === undefined)
          .map((k) => (
            <StillView
              key={k}
              kind={k === 'yard3d' ? 'yard' : 'hound'}
              w={PIC_W}
              h={PIC_H}
              facts={{ name: kennel.name, look: houndLookOf(kennel), outfit: outfitOf(kennel), house: yard?.spots.house ?? null, garden }}
              onDone={(uri: string | null) => setStills((x) => ({ ...x, [k]: uri }))}
            />
          ))}
      </View>
    ) : null;

  // Never wider than its share of the row.
  const tileW = rowW > 0 ? Math.min(thumbW, Math.floor((rowW - PICS_GAP * (offered.length - 1)) / offered.length)) : 0;

  const picker =
    offered.length > 1 ? (
      <View style={{ alignSelf: 'stretch', gap: 6 }}>
        <Text style={[styles.label, { color: withAlpha(tint.text, 0.62) }]}>Picture</Text>
        <View style={styles.pics} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
          {(tileW > 0 ? offered : []).map((k) => {
            const on = k === shown;
            const r3 = ready(k);
            const name =
              k === 'stats' ? 'Stats' : k === 'card' ? 'Picture' : k === 'yard3d' ? 'Yard 3D' : k === 'yard2d' ? 'Yard' : k === 'hound' ? (kennel?.name ?? 'Hound') : `${kennel?.name ?? 'Hound'} 3D`;
            // The 3D ones say so on the picture, so the name under it has the tile's width.
            const is3d = k === 'yard3d' || k === 'hound3d';
            const short = is3d ? name.slice(0, -3) : name;
            return (
              <Pressable
                key={k}
                onPress={() => r3 === true && setPic(k)}
                disabled={r3 !== true}
                style={styles.picOpt}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, disabled: r3 !== true }}
                accessibilityLabel={name}
              >
                <View
                  style={[
                    styles.thumb,
                    { width: tileW, height: thumbH, borderColor: withAlpha(tint.text, 0.18), backgroundColor: withAlpha(tint.text, 0.04) },
                    on && { borderWidth: 2, borderColor: tint.accent, backgroundColor: withAlpha(tint.accent, 0.18) },
                  ]}
                >
                  {r3 === 'drawing' ? (
                    <ActivityIndicator color={tint.accent} />
                  ) : k === 'stats' ? (
                    <Text style={[styles.statsThumb, { color: on ? tint.text : withAlpha(tint.text, 0.7), fontSize: Math.round(thumbH * 0.42) }]}>123</Text>
                  ) : k === 'card' ? (
                    <ImageSquareIcon size={Math.round(thumbH * 0.55)} color={on ? tint.text : withAlpha(tint.text, 0.7)} />
                  ) : k === 'yard2d' ? (
                    yard2d(tileW, thumbH)
                  ) : k === 'hound' ? (
                    kennel ? (
                      <Hound2D k={kennel} size={Math.round(thumbH * 0.75)} />
                    ) : null
                  ) : (
                    <Image source={{ uri: stills[k]! }} style={{ width: tileW, height: thumbH }} />
                  )}
                  {is3d ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>3D</Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  style={[styles.picName, { color: on ? tint.text : withAlpha(tint.text, 0.6) }, on && { fontFamily: font.headingSemibold }]}
                  numberOfLines={1}
                >
                  {short}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    ) : null;

  return { shown, hero, picker, offstage };
}

const styles = StyleSheet.create({
  pic: { width: PIC_W, height: PIC_H, borderRadius: 16 },
  offstage: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  label: { fontSize: 12.5 },
  pics: { flexDirection: 'row', gap: PICS_GAP, alignSelf: 'stretch' },
  picOpt: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  thumb: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: { position: 'absolute', right: 3, bottom: 3, borderRadius: 5, paddingHorizontal: 4, backgroundColor: 'rgba(22,24,38,0.78)' },
  badgeText: { fontFamily: font.headingSemibold, fontSize: 9, lineHeight: 13, color: '#ffffff' },
  picName: { fontFamily: font.body, fontSize: 12 },
  statsThumb: { fontFamily: font.headingSemibold, letterSpacing: -0.5 },
});
