import { BackRow } from '../components/HomeButton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeftIcon, BoneIcon, CheckCircleIcon, GhostIcon,
  LeafIcon, LockSimpleIcon, PlusIcon, ShovelIcon, TrophyIcon } from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { color, font, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import {
  BACKGROUNDS,
  DIG_ITEMS,
  FRAMES,
  ICONS,
  isCollectionOnSale,
  SEASONAL_COLLECTIONS,
  type SeasonalCollectionId,
  type BackgroundStyle,
  type CosmeticSlot,
  type FrameStyle,
  type IconStyle,
} from '../cosmetics/catalog';
import {
  equipCosmetic,
  getMyEquippedCosmetics,
  getMyPurchasedItemIds,
  purchaseCosmetic,
  type EquippedCosmetics,
} from '../cosmetics/cosmeticsApi';
import { getMyHoundScore, type HoundScore } from '../challenges/scoreApi';
import { listChallengeUnlockGates, type ChallengeUnlockGates } from '../challenges/unlockGatesApi';
import { earnedGreen, nextUnlock, unlockShare } from '../challenges/unlockProgress';
import { useGameLevels } from '../challenges/gameLevels';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { getBoneDig } from '../goals/boneDigApi';
import { isSupabaseConfigured } from '../lib/supabase';
import { levelProgressForXp } from '../challenges/leveling';
import type { BonesPackOffer } from '../bones/purchasesApi';
import { BonesPacksCard } from '../bones/BonesPacksCard';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { useRewardedBones } from '../ads/rewardedBones';
import { WatchAdCard } from '../ads/WatchAdCard';
import { notifyBonesChanged } from '../bones/bonesChanged';

type LockerTab = 'locker' | 'shop';

export function LockerScreen({ onBack, onOpenGames }: { onBack: () => void; onOpenGames?: () => void }) {
  const { user } = useAuth();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [tab, setTab] = useState<LockerTab>('locker');

  // null covers both "hasn't loaded yet" and "failed to load" — same
  // never-show-a-guessed-number reasoning as SettingsScreen's own
  // houndScore fetch. Everything below (unlock/afford checks, the
  // header) just waits rather than assuming 0 XP/Bones, which would
  // flash every item as freshly locked/unaffordable for a real player.
  const [houndScore, setHoundScore] = useState<HoundScore | null>(null);
  const [equipped, setEquipped] = useState<EquippedCosmetics | null>(null);
  const [purchasedIds, setPurchasedIds] = useState<Set<string> | null>(null);
  // Bone Dig pieces found in all, for the Dig items' notes.
  const [digPieces, setDigPieces] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The locked games (0067), for "Next game" under Earned by playing.
  const [unlockGates, setUnlockGates] = useState<ChallengeUnlockGates>({});
  const [equippingId, setEquippingId] = useState<string | null>(null);
  const [buyingId, setBuyingId] = useState<string | null>(null);

  // Real-money packs — separate from the cosmetics catalog, shown above
  // the tabs with the balance and the ad, so getting Bones is one tap
  // from Home. Fetching them touches the RevenueCat SDK, not just
  // Supabase. null means "hasn't loaded yet"; a load failure sets
  // bonesOffersError instead of leaving this stuck on null forever.
  const [bonesOffers, setBonesOffers] = useState<BonesPackOffer[] | null>(null);
  const [bonesOffersError, setBonesOffersError] = useState<string | null>(null);

  const currencyName = useCurrencyName();

  // "Add Bones" shortcuts (next to the balance, and on items you can't
  // afford yet) just scroll down to the packs card rather than opening
  // anything new — the store's own purchase sheet stays the one place a
  // real-money buy happens. Only offered once there are packs to show:
  // while they're loading, or if the store can't provide any, there's
  // nothing worth scrolling to.
  const scrollRef = useRef<ScrollView>(null);
  const [packsY, setPacksY] = useState<number | null>(null);
  const canAddBones = !bonesOffersError && !!bonesOffers && bonesOffers.length > 0;
  const scrollToPacks = () => {
    if (packsY !== null) scrollRef.current?.scrollTo({ y: Math.max(0, packsY - 12), animated: true });
  };

  const reload = useCallback(() => {
    if (!user?.id) return;
    Promise.all([getMyHoundScore(user.id), getMyEquippedCosmetics(user.id), getMyPurchasedItemIds(user.id)])
      .then(([score, cosmetics, purchased]) => {
        setHoundScore(score);
        setEquipped(cosmetics);
        setPurchasedIds(new Set(purchased));
        setLoadError(null);
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Could not load your locker.'));
    if (isSupabaseConfigured) {
      listChallengeUnlockGates()
        .then(setUnlockGates)
        .catch(() => {});
      getBoneDig()
        .then((d) => setDigPieces(d.pieces))
        .catch(() => {});
    }
  }, [user?.id]);

  useFocusEffect(reload);

  // Tapping an already-equipped item un-equips it (p_item_id: null,
  // always allowed); tapping any other owned item equips it.
  // equip_cosmetic re-checks ownership itself server-side, so a stale
  // local read can't let someone equip something they don't actually
  // have — this can only fail safe, never succeed wrongly.
  const toggleEquip = async (slot: CosmeticSlot, itemId: string, alreadyEquipped: boolean) => {
    setEquippingId(itemId);
    try {
      await equipCosmetic(slot, alreadyEquipped ? null : itemId);
      setEquipped((prev) => ({
        frameId: slot === 'frame' ? (alreadyEquipped ? null : itemId) : (prev?.frameId ?? null),
        backgroundId: slot === 'background' ? (alreadyEquipped ? null : itemId) : (prev?.backgroundId ?? null),
        iconId: slot === 'icon' ? (alreadyEquipped ? null : itemId) : (prev?.iconId ?? null),
      }));
    } catch (e) {
      Alert.alert('Could not equip that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setEquippingId(null);
    }
  };

  // purchase_cosmetic re-derives the price and the caller's own real
  // Bones balance server-side — a stale local balance can't let someone
  // buy something they can't actually afford. The local balance/ownership
  // patch below just reflects what the RPC already did, same "the write
  // already succeeded, no round-trip would tell us more" shape
  // FriendDetailScreen's own kudos count uses.
  const buyItem = async (item: FrameStyle | BackgroundStyle | IconStyle) => {
    setBuyingId(item.id);
    try {
      await purchaseCosmetic(item.id);
      setPurchasedIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
      setHoundScore((prev) => (prev ? { ...prev, bonesBalance: prev.bonesBalance - (item.costBones ?? 0) } : prev));
    } catch (e) {
      Alert.alert('Could not buy that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBuyingId(null);
    }
  };


  // Watch an ad for Bones (0114_rewarded_ads.sql), when Admin has ads on.
  const rewardedBones = useRewardedBones(isSupabaseConfigured ? user?.id : null, (bones) => {
    setHoundScore((prev) => (prev ? { ...prev, bonesBalance: prev.bonesBalance + bones } : prev));
    notifyBonesChanged();
  });

  const xpTotal = houndScore?.xpTotal ?? null;
  const bonesBalance = houndScore?.bonesBalance ?? null;
  const bonesEarned = houndScore?.bonesEarnedTotal ?? null;
  // Games open by Hound level now (0421); Bones earned only while Admin
  // has levels off.
  const { levels: gameLevels } = useGameLevels();
  const byLevel = gameLevels?.on ?? true;
  const nextGame = bonesEarned !== null && !byLevel ? nextUnlock(unlockGates, bonesEarned) : null;
  const nextGameName = nextGame ? CHALLENGE_TYPES.find((t) => t.id === nextGame.kind)?.name ?? null : null;

  const renderItem = (item: FrameStyle | BackgroundStyle | IconStyle, slot: CosmeticSlot) => {
    const isShopItem = item.costBones !== null;
    const isDigItem = item.digPieces != null;
    const isDoorPrize = !!item.doorPrize;
    const owned =
      isShopItem || isDigItem || isDoorPrize
        ? !!purchasedIds?.has(item.id)
        : xpTotal !== null && item.unlockXp !== null && xpTotal >= item.unlockXp;
    const isEquipped =
      slot === 'frame' ? equipped?.frameId === item.id : slot === 'background' ? equipped?.backgroundId === item.id : equipped?.iconId === item.id;
    const affordable = isShopItem && bonesBalance !== null && item.costBones !== null && bonesBalance >= item.costBones;
    const busy = equippingId === item.id || buyingId === item.id;

    const needsMoreBones = isShopItem && !owned && !affordable && bonesBalance !== null;

    const handlePress = () => {
      if (busy) return;
      if (owned) {
        toggleEquip(slot, item.id, !!isEquipped);
      } else if (isShopItem && affordable) {
        buyItem(item);
      } else if (needsMoreBones && canAddBones) {
        scrollToPacks();
      }
    };

    let noteText: string;
    if (owned) {
      noteText = isEquipped ? 'Equipped — tap to remove' : 'Tap to equip';
    } else if (isDoorPrize) {
      noteText = 'Behind the last door of a Daily Doors challenge';
    } else if (isDigItem) {
      noteText = `Dig up ${item.digPieces} pieces in Bone Dig${digPieces !== null ? ` · you have ${digPieces}` : ''}`;
    } else if (isShopItem) {
      noteText = affordable ? `Buy for ${item.costBones} ${currencyName}` : `Need ${item.costBones} ${currencyName}`;
    } else {
      // XOR invariant (catalog.ts) guarantees unlockXp is set here — the
      // ?? 0 is just to satisfy the nullable type, not a real fallback.
      noteText = `Unlocks at level ${levelProgressForXp(item.unlockXp ?? 0).level}`;
    }

    return (
      <Pressable
        key={item.id}
        style={styles.itemRow}
        disabled={busy || (!owned && !(isShopItem && affordable) && !(needsMoreBones && canAddBones))}
        onPress={handlePress}
      >
        {/* Previews this item combined with whatever's equipped in the
            other slot, not in isolation — so picking a frame shows it
            against your actual current background, and vice versa. */}
        <Avatar
          initials={user?.initials ?? '?'}
          tint={colors.accent800}
          size={36}
          fontSize={12}
          frameId={slot === 'frame' ? item.id : equipped?.frameId}
          backgroundId={slot === 'background' ? item.id : equipped?.backgroundId}
          iconId={slot === 'icon' ? item.id : equipped?.iconId}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.itemName}>{item.name}</Text>
          <Text style={styles.itemNote}>
            {noteText}
            {needsMoreBones && canAddBones && <Text style={styles.itemNoteAction}>{` · Add ${currencyName}`}</Text>}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator color={colors.accent} />
        ) : owned ? (
          isEquipped && <CheckCircleIcon size={18} color={color.accent} weight="fill" />
        ) : !isShopItem ? (
          <LockSimpleIcon size={16} color={withAlpha(colors.text, 0.4)} />
        ) : null}
      </Pressable>
    );
  };

  const leveledFrames = FRAMES.filter((f) => f.unlockXp !== null);
  const leveledBackgrounds = BACKGROUNDS.filter((b) => b.unlockXp !== null);
  const leveledIcons = ICONS.filter((i) => i.unlockXp !== null);
  // Seasonal items get their own card below, not the evergreen lists.
  const shopFrames = FRAMES.filter((f) => f.costBones !== null && !f.collection);
  const shopBackgrounds = BACKGROUNDS.filter((b) => b.costBones !== null && !b.collection);
  const shopIcons = ICONS.filter((i) => i.costBones !== null && !i.collection);

  // Seasonal drops, one card each: everything while it's on sale;
  // afterwards only what this viewer already owns (still equippable
  // forever), and the card disappears for anyone who didn't buy anything.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const seasons = Object.values(SEASONAL_COLLECTIONS)
    .map((collection) => {
      const onSale = isCollectionOnSale(collection.id);
      const items: { item: FrameStyle | BackgroundStyle | IconStyle; slot: CosmeticSlot }[] = [
        ...FRAMES.filter((f) => f.collection === collection.id).map((item) => ({ item, slot: 'frame' as const })),
        ...BACKGROUNDS.filter((b) => b.collection === collection.id).map((item) => ({ item, slot: 'background' as const })),
        ...ICONS.filter((i) => i.collection === collection.id).map((item) => ({ item, slot: 'icon' as const })),
      ].filter(({ item }) => onSale || !!purchasedIds?.has(item.id));
      // Calendar days left in the viewer's own time zone, counting today,
      // so the sale's final day reads "last day", not "1 day left".
      const saleLastDay = new Date(new Date(collection.availableUntil).getTime() - 1);
      saleLastDay.setHours(0, 0, 0, 0);
      const daysLeft = Math.max(1, Math.round((saleLastDay.getTime() - today.getTime()) / 86_400_000) + 1);
      return { collection, onSale, items, daysLeft };
    })
    .filter((s) => s.items.length > 0);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.container}>
        <BackRow label="Back" onBack={onBack} />

        <View style={styles.headerRow}>
          <Avatar
            initials={user?.initials ?? '?'}
            tint={colors.accent800}
            size={56}
            fontSize={18}
            frameId={equipped?.frameId}
            backgroundId={equipped?.backgroundId}
            iconId={equipped?.iconId}
          />
          <View style={{ gap: 2 }}>
            <Text style={text.h2}>Your look</Text>
            <Text style={styles.footNote}>
              {xpTotal !== null ? `Level ${levelProgressForXp(xpTotal).level} · ${xpTotal.toLocaleString()} XP` : 'Loading…'}
            </Text>
          </View>
        </View>

        {loadError && <Text style={styles.errorNote}>{loadError}</Text>}

        {/* Bones first, above the tabs, so topping up is one tap from
            Home's Bones chip whichever tab is up: the balance, watch an
            ad, and the packs. */}
        <Card style={{ gap: 14 }} elevated={false}>
          <View style={styles.balanceRow}>
            <Text style={[styles.balanceTitle, { flex: 1 }]}>{currencyName}</Text>
            {canAddBones && (
              <Button
                label={`Add ${currencyName}`}
                variant="primary"
                small
                icon={<PlusIcon size={13} color={colors.accent} weight="bold" />}
                onPress={scrollToPacks}
              />
            )}
          </View>
          {/* Two numbers (Steve, Nov 2026): what you can spend, bought
              Bones included, and what you've earned by playing, which
              never goes down and is what opens locked games. */}
          <View style={styles.balanceGrid}>
            <View style={styles.balanceBox}>
              <View style={styles.balanceBoxTop}>
                <BoneIcon size={15} color={color.accent} weight="fill" />
                <Text style={styles.balanceLabel}>To spend</Text>
              </View>
              <Text style={styles.balanceValue}>{bonesBalance !== null ? bonesBalance.toLocaleString() : '—'}</Text>
              <Text style={styles.balanceSub}>Clothes, the yard, seeds and more</Text>
            </View>
            <View style={[styles.balanceBox, styles.earnedBox]}>
              <View style={styles.balanceBoxTop}>
                <TrophyIcon size={15} color={earnedGreen(colors)} weight="fill" />
                <Text style={[styles.balanceLabel, { color: earnedGreen(colors) }]}>Earned by playing</Text>
              </View>
              <Text style={[styles.balanceValue, { color: earnedGreen(colors) }]}>
                {bonesEarned !== null ? bonesEarned.toLocaleString() : '—'}
              </Text>
              <Text style={styles.balanceSub}>All time. Opens new games.</Text>
            </View>
          </View>
          {nextGame && nextGameName && bonesEarned !== null && (
            <View style={{ gap: 6 }}>
              <View style={styles.nextRow}>
                <Text style={styles.nextText}>
                  Next game: <Text style={styles.nextName}>{nextGameName}</Text> at {nextGame.bones.toLocaleString()} earned
                </Text>
                <Text style={styles.nextToGo}>{nextGame.toGo.toLocaleString()} to go</Text>
              </View>
              <View style={styles.nextTrack}>
                <View style={[styles.nextFill, { width: `${Math.round(unlockShare(bonesEarned, nextGame.bones) * 100)}%` }]} />
              </View>
            </View>
          )}
          <Text style={styles.footNote}>
            {byLevel
              ? `${currencyName} are for spending. New games to start open with your level.`
              : `Bought ${currencyName} are for spending. Only ${currencyName} earned by playing open games.`}
          </Text>
          {onOpenGames && (byLevel || Object.keys(unlockGates).length > 0) && (
            <Pressable onPress={onOpenGames} accessibilityRole="link" hitSlop={6}>
              <Text style={styles.gamesLink}>{byLevel ? 'See the games you can start ›' : 'See the games you can open ›'}</Text>
            </Pressable>
          )}
        </Card>

        <WatchAdCard ads={rewardedBones} currencyName={currencyName} />

        {/* Measured so the "Add" shortcuts know where to scroll. */}
        <View onLayout={(e) => setPacksY(e.nativeEvent.layout.y)}>
          {user?.id && (
            <BonesPacksCard
              userId={user.id}
              currencyName={currencyName}
              onCredited={(bones) =>
                setHoundScore((prev) => (prev ? { ...prev, bonesBalance: prev.bonesBalance + bones } : prev))
              }
              onOffers={(offers, error) => {
                setBonesOffers(offers);
                setBonesOffersError(error);
              }}
            />
          )}
        </View>

        <View style={styles.tabRow}>
          <Pressable style={[styles.tabButton, tab === 'locker' && styles.tabButtonActive]} onPress={() => setTab('locker')}>
            <Text style={[styles.tabLabel, tab === 'locker' && styles.tabLabelActive]}>Unlocks</Text>
          </Pressable>
          <Pressable style={[styles.tabButton, tab === 'shop' && styles.tabButtonActive]} onPress={() => setTab('shop')}>
            <Text style={[styles.tabLabel, tab === 'shop' && styles.tabLabelActive]}>Shop</Text>
          </Pressable>
        </View>

        {tab === 'locker' ? (
          <>
            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Frames</Text>
              {leveledFrames.map((f) => renderItem(f, 'frame'))}
            </Card>

            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Backgrounds</Text>
              {leveledBackgrounds.map((b) => renderItem(b, 'background'))}
            </Card>

            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Icons</Text>
              {leveledIcons.map((i) => renderItem(i, 'icon'))}
            </Card>

            <Card style={{ gap: 4 }} elevated={false}>
              <View style={styles.digHeader}>
                <ShovelIcon size={18} color={colors.amber} weight="fill" />
                <Text style={text.h4}>Bone Dig</Text>
              </View>
              <Text style={styles.footNote}>
                Finish your daily goals to dig once a day. Some digs turn up a piece toward these.
              </Text>
              {DIG_ITEMS.map((i) => renderItem(i, i.slot))}
            </Card>
          </>
        ) : (
          <>
            {seasons.map(({ collection, onSale, items, daysLeft }) => {
              const SeasonIcon = SEASON_ICONS[collection.id] ?? GhostIcon;
              return (
                <Card
                  key={collection.id}
                  style={[
                    styles.seasonCard,
                    { borderColor: withAlpha(collection.color, 0.55), backgroundColor: withAlpha(collection.color, 0.08) },
                  ]}
                  elevated={false}
                >
                  <View style={styles.seasonHeader}>
                    <SeasonIcon size={20} color={collection.color} weight="fill" />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={text.h4}>{collection.name}</Text>
                      <Text style={[styles.seasonNote, { color: collection.color }]}>
                        {onSale
                          ? `Limited time · ${daysLeft === 1 ? 'last day' : `${daysLeft} days left`} · yours to keep`
                          : 'No longer sold — these are yours to keep.'}
                      </Text>
                    </View>
                  </View>
                  {/* Same Frames / Backgrounds / Icons grouping as the
                      evergreen shop below — only groups with something to
                      show (after the sale, just what the viewer owns). */}
                  {SEASON_GROUPS.map(({ slot, label }) => {
                    const group = items.filter((h) => h.slot === slot);
                    if (group.length === 0) return null;
                    return (
                      <View key={slot} style={styles.seasonGroup}>
                        <Text style={text.h4}>{label}</Text>
                        {group.map(({ item }) => renderItem(item, slot))}
                      </View>
                    );
                  })}
                </Card>
              );
            })}

            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Frames</Text>
              {shopFrames.map((f) => renderItem(f, 'frame'))}
            </Card>

            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Backgrounds</Text>
              {shopBackgrounds.map((b) => renderItem(b, 'background'))}
            </Card>

            <Card style={{ gap: 4 }} elevated={false}>
              <Text style={text.h4}>Icons</Text>
              {shopIcons.map((i) => renderItem(i, 'icon'))}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const SEASON_GROUPS: { slot: CosmeticSlot; label: string }[] = [
  { slot: 'frame', label: 'Frames' },
  { slot: 'background', label: 'Backgrounds' },
  { slot: 'icon', label: 'Icons' },
];

// Each drop's glyph; its colour comes from the collection itself.
const SEASON_ICONS: Record<SeasonalCollectionId, React.ComponentType<any>> = {
  halloween_2026: GhostIcon,
  thanksgiving_2026: LeafIcon,
};

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    digHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    seasonCard: { gap: 4, borderWidth: 1 },
    seasonHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 4 },
    seasonNote: { fontSize: 12, fontFamily: font.heading },
    seasonGroup: { gap: 4, paddingTop: 10 },
    container: { padding: 16, gap: 16, paddingBottom: 48 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    errorNote: { fontSize: 12.5, color: colors.amber },
    tabRow: {
      flexDirection: 'row',
      gap: 6,
      backgroundColor: withAlpha(colors.text, 0.06),
      borderRadius: 10,
      padding: 4,
    },
    tabButton: { flex: 1, paddingVertical: 8, borderRadius: 7, alignItems: 'center' },
    tabButtonActive: { backgroundColor: colors.surface },
    tabLabel: { fontSize: 13.5, fontFamily: font.heading, color: withAlpha(colors.text, 0.55) },
    tabLabelActive: { color: colors.text },
    balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    balanceTitle: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    balanceLabel: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    balanceValue: { fontFamily: font.headingSemibold, fontSize: 26, color: colors.text },
    balanceSub: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    balanceGrid: { flexDirection: 'row', gap: 10 },
    balanceBox: { flex: 1, gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    balanceBoxTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    earnedBox: { backgroundColor: withAlpha(color.green, 0.1), borderWidth: 1, borderColor: withAlpha(color.green, 0.3) },
    nextRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    nextText: { flex: 1, fontSize: 13, color: colors.text },
    nextName: { fontFamily: font.headingSemibold },
    nextToGo: { fontFamily: font.headingSemibold, fontSize: 13, color: earnedGreen(colors) },
    nextTrack: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    nextFill: { height: 8, borderRadius: 4, backgroundColor: color.green },
    gamesLink: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.accentActive },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.07),
    },
    itemName: { fontSize: 14.5, color: colors.text, fontFamily: font.body },
    itemNote: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    itemNoteAction: { color: colors.accent },
  });
}
