import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { HAS_3D } from '../health/nativeBuild';
import { buyItem, equipItem, getFetchState, type FetchItem, type FetchState } from './fetchApi';
import { houndLookOf } from './houndLook';
import { swatch, type TrailLooks } from './trailLooks';
import type { FetchTrail3DProps, TrailHandle } from './FetchTrail3D';

// The Trail shop (0325): looks for Fetch Trail, bought with Bones, or since
// 0344 with treats from the Treat jar (each day's best run for treats banks;
// 2.5 treats a Bone, Admin's rate; Steve, Dec 2026). Board
// and rocket skins, trail themes and extras, tried on your hound (in your
// Kennel look) before you buy. Looks only: nothing here helps you run
// further; gear comes from Move points.

type Tab = FetchItem['category'];
const TABS: { key: Tab; label: string }[] = [
  { key: 'board', label: 'Boards' },
  { key: 'rocket', label: 'Rockets' },
  { key: 'trail', label: 'Trails' },
  { key: 'extra', label: 'Extras' },
];

let Preview3D: React.ForwardRefExoticComponent<FetchTrail3DProps & React.RefAttributes<TrailHandle>> | null = null;
function preview3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Preview3D) Preview3D = require('./FetchTrail3D').FetchTrail3D;
  } catch {
    return null;
  }
  return Preview3D;
}

export function TrailShopScreen({ onBack }: { onBack: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const currencyName = useCurrencyName();
  const [st, setSt] = useState<FetchState | null | undefined>(undefined);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [tab, setTab] = useState<Tab>('board');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getFetchState()
      .then(setSt)
      .catch(() => setSt(null));
  }, []);
  // Read again whenever the shop comes into view, so a rate Admin changed shows at once.
  useFocusEffect(load);
  useEffect(() => {
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);

  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  const items = (st?.items ?? []).filter((i) => i.category === tab);
  const equippedId = st ? st.equipped[tab] : null;
  const sel = items.find((i) => i.id === (picked ?? equippedId)) ?? null;
  // What the preview wears: what's equipped, with the picked item tried on.
  const looks: TrailLooks = useMemo(() => {
    const base = st?.equipped ?? { board: 'board_classic', rocket: 'rocket_classic', trail: 'trail_woodland', extra: null };
    return sel ? { ...base, [tab]: sel.id } : base;
  }, [st, sel, tab]);

  const act = async (pay: 'bones' | 'treats' = 'bones') => {
    if (!sel || busy) return;
    setBusy(true);
    try {
      if (!sel.owned) {
        await buyItem(sel.id, pay);
        if (pay === 'bones') notifyBonesChanged();
      } else await equipItem(sel.id);
      setPicked(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const on = !!sel && equippedId === sel.id;
  const afford = !!sel && (st?.bones ?? 0) >= sel.price;
  const affordTreats = !!sel && (st?.jar?.balance ?? 0) >= sel.priceTreats;
  // Not yours yet: buy it either way, Bones or treats.
  const buying = !!sel && !sel.owned;
  const label = !sel
    ? 'Pick something to try on'
    : on
      ? tab === 'extra'
        ? `Take off ${sel.name}`
        : 'Equipped'
      : sel.owned
        ? `Equip ${sel.name}`
        : afford
          ? `Buy ${sel.name} · ${sel.price.toLocaleString()} ${currencyName}`
          : `Needs ${sel.price.toLocaleString()} ${currencyName}`;
  const canAct = !!sel && (tab === 'extra' ? sel.owned || afford : !on && (sel.owned || afford));
  const View3D = preview3D();

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Fetch Trail" onBack={onBack} />
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={text.h4}>Trail shop</Text>
            <Text style={styles.muted}>Looks for your runs, on your hound in its Kennel look</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.statLabel}>{currencyName.toUpperCase()}</Text>
            <Text style={[styles.statValue, { color: colors.amber }]}>{(st?.bones ?? 0).toLocaleString()}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.statLabel}>TREATS</Text>
            <Text style={[styles.statValue, { color: '#e0b84a' }]}>{(st?.jar?.balance ?? 0).toLocaleString()}</Text>
          </View>
        </View>
      </View>
      {View3D ? <View3D w={width} h={260} look={look} looks={looks} preview previewGear={tab === 'rocket' ? 'rocket' : 'board'} /> : <View style={{ height: 12 }} />}
      {st === undefined ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.tabs}>
            {TABS.map((t) => (
              <Pressable
                key={t.key}
                onPress={() => (setTab(t.key), setPicked(null))}
                style={[styles.tab, t.key === tab && { backgroundColor: colors.accent }]}
                accessibilityRole="button"
              >
                <Text style={[styles.tabText, t.key === tab && { color: '#ffffff' }]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.grid}>
            {items.map((i) => {
              const sw = swatch(i.id);
              const isOn = equippedId === i.id;
              const isSel = sel?.id === i.id;
              return (
                <Pressable
                  key={i.id}
                  onPress={() => setPicked(i.id)}
                  style={[styles.item, { borderColor: isSel ? colors.amber : withAlpha(colors.text, 0.12) }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${i.name}, ${isOn ? 'equipped' : i.owned ? 'owned' : `${i.price} ${currencyName}`}`}
                >
                  <View style={[styles.swatch, { backgroundColor: sw.fill, borderColor: sw.ring }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{i.name}</Text>
                    <Text style={[styles.itemTag, { color: isOn ? colors.green : i.owned ? withAlpha(colors.text, 0.65) : colors.amber }]}>
                      {isOn
                        ? 'Equipped'
                        : i.owned
                          ? 'Owned'
                          : `${i.seasonal ? 'Seasonal · ' : ''}${i.price.toLocaleString()} ${currencyName} · ${i.priceTreats.toLocaleString()} treats`}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.muted}>
            Pay with {currencyName} or treats. Each day the treats from your best run go into your jar (up to {(st?.jar?.dayCap ?? 1000).toLocaleString()} a day;{' '}
            {(st?.jar?.perBone ?? 2.5).toLocaleString()} treats a {currencyName.replace(/s$/, '')}). Looks only: nothing here helps you run further. Gear comes from your Move
            points, and Golden Bones keep a run going after a crash (100 to 500 {currencyName}, bought when you need one).
          </Text>
        </ScrollView>
      )}
      <View style={styles.pinned}>
        {buying && sel ? (
          // Bones or treats, side by side (0344).
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label={`${sel.price.toLocaleString()} ${currencyName}`} variant="primary" onPress={() => act('bones')} disabled={!afford || busy} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={affordTreats ? `${sel.priceTreats.toLocaleString()} treats` : `${(sel.priceTreats - (st?.jar?.balance ?? 0)).toLocaleString()} more treats`}
                variant="secondary"
                onPress={() => act('treats')}
                disabled={!affordTreats || busy}
              />
            </View>
          </View>
        ) : (
          <Button label={label} variant="primary" onPress={() => act()} disabled={!canAct || busy} />
        )}
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
    titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
    muted: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    statLabel: { fontSize: 11, fontFamily: font.headingSemibold, letterSpacing: 1, color: withAlpha(colors.text, 0.6) },
    statValue: { fontSize: 20, fontFamily: font.heading },
    body: { padding: 16, gap: 10 },
    tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.surface, borderRadius: 12, padding: 4 },
    tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    tabText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    item: { width: '48.5%', minHeight: 60, borderRadius: 12, borderWidth: 2, padding: 8, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10 },
    swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
    itemName: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    itemTag: { fontSize: 12, fontFamily: font.headingSemibold },
    pinned: { paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 },
  });
}
