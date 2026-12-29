import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { HoundGameNeighborsSection } from './HoundGameNeighborsSection';
import { HoundGameBossSection } from './HoundGameBossSection';
import { HoundGameVersionsSection } from './HoundGameVersionsSection';
import { HoundGameValleyXpSection } from './HoundGameValleyXpSection';
import { HoundGameUsageSection } from './HoundGameUsageSection';
import { HoundGameCallsSection } from './HoundGameCallsSection';
import { HoundGameInvitesSection } from './HoundGameInvitesSection';
import { HoundGamePushesSection } from './HoundGamePushesSection';
import { AdminTabs } from './AdminParts';
import type { AdminUserSummary } from '../admin/adminApi';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getHoundGameCoins,
  getHoundGameShop,
  getHoundGameGear,
  getHoundGameLive,
  getHoundGameSaves,
  getHoundGameValley,
  getHoundGameOverview,
  setHoundGameCoins,
  setHoundGameShop,
  setHoundGameShopItem,
  setHoundGameGear,
  setHoundGameLive,
  setHoundGameValley,
  setHoundGameValleyId,
  setHoundGameLevel,
  type HoundGameCoins,
  type HoundGameShop,
  type HoundGameGear,
  type HoundGameLive,
  type HoundGameSaves,
  type HoundGameValley,
  type ValleyKind,
  type ValleyNumbers,
  type HoundGameLevel,
  type HoundGameOverview,
} from '../admin/houndGameApi';
import { LegendsOpensSection } from '../legends/LegendsOpensSection';

// Admin → Overview → Games → The hound game (0486): the separate game that
// signs in with a Hound account. Who plays it, who signed up there, and its
// levels, which are added and changed here with no migration.

// Pills over the card (Steve, Dec 2026: "Create pills, since it's getting
// larger and I don't want to scroll all the way"): each shows one group of
// sections. A new section goes in the pill it belongs to, or a new pill.
export type HoundGamePill = 'players' | 'puzzles' | 'valley' | 'rewards' | 'social';
export const HOUND_GAME_PILLS: { id: HoundGamePill; label: string }[] = [
  { id: 'players', label: 'Players' },
  { id: 'puzzles', label: 'Puzzles' },
  { id: 'valley', label: 'Valley' },
  { id: 'rewards', label: 'Rewards' },
  { id: 'social', label: 'Social' },
];

const FIELDS: { key: keyof Draft; label: string; words?: boolean }[] = [
  { key: 'id', label: 'Id (the game’s own, like bridge)', words: true },
  { key: 'name', label: 'Name', words: true },
  { key: 'sort', label: 'Order' },
  { key: 'moves', label: 'Moves' },
  { key: 'maxScore', label: 'Highest score allowed' },
  { key: 'minSeconds', label: 'Fewest seconds it can take' },
  { key: 'seed', label: 'Fixed deal (blank: a new one a day)' },
];

interface Draft {
  id: string;
  name: string;
  sort: string;
  moves: string;
  maxScore: string;
  minSeconds: string;
  seed: string;
  enabled: boolean;
  battle: boolean;
  isNew: boolean;
}

const draftOf = (l: HoundGameLevel): Draft => ({
  id: l.id,
  name: l.name,
  sort: String(l.sort),
  moves: String(l.moves),
  maxScore: String(l.maxScore),
  minSeconds: String(l.minSeconds),
  seed: l.seed == null ? '' : String(l.seed),
  enabled: l.enabled,
  battle: l.battle,
  isNew: false,
});

export function HoundGameAdminCard({
  onLoaded,
  onOpenUser,
  pill: pillProp,
  onPill,
}: {
  onLoaded?: (d: HoundGameOverview) => void;
  onOpenUser?: (u: AdminUserSummary) => void;
  pill?: HoundGamePill;
  onPill?: (p: HoundGamePill) => void;
}) {
  const [pillOwn, setPillOwn] = useState<HoundGamePill>('players');
  const pill = pillProp ?? pillOwn;
  const choosePill = (p: HoundGamePill) => {
    setPillOwn(p);
    onPill?.(p);
  };
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<HoundGameOverview | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHoundGameOverview()
      .then((d) => {
        setData(d);
        loaded.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await setHoundGameLevel({
        id: draft.id,
        name: draft.name,
        sort: Number(draft.sort) || 0,
        moves: Number(draft.moves),
        maxScore: Number(draft.maxScore),
        minSeconds: Number(draft.minSeconds) || 0,
        seed: draft.seed === '' ? null : Number(draft.seed),
        enabled: draft.enabled,
        battle: draft.battle,
      });
      setDraft(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!data) return <Text style={styles.note}>The hound game isn’t on this server yet (run 0486).</Text>;

  const stats: [string, string][] = [
    ['Signed in today / 7 days / ever', `${data.today} / ${data.week} / ${data.players}`],
    ['Signed up in the game', `${data.madeHere}`],
    ['of those, opened Hound since', `${data.madeHereHound}`],
    ['Finished a puzzle, ever', `${data.scored}`],
    ['Puzzles played · won (7 days)', `${data.runs7d.toLocaleString()} · ${data.wins7d.toLocaleString()}`],
    ['of those, Free play (people)', `${data.free7d.toLocaleString()} (${data.freePeople7d})`],
    ['Played on more than one day (7 days)', `${data.cameBack7d}`],
  ];

  return (
    <View style={{ gap: 12 }}>
      <AdminTabs tabs={HOUND_GAME_PILLS} value={pill} onChange={choosePill} />
      {pill === 'players' && (
        <>
          <Card style={{ gap: 6 }} elevated={false}>
            {stats.map(([k, v]) => (
              <View key={k} style={styles.stat}>
                <Text style={styles.statK}>{k}</Text>
                <Text style={styles.statV}>{v}</Text>
              </View>
            ))}
          </Card>
          <HoundGameVersionsSection onOpenUser={onOpenUser} />
          <HoundGameUsageSection />
          <SavesSection />
          <LegendsOpensSection />
        </>
      )}
      {pill === 'valley' && (
        <>
          <ValleySection />
          <HoundGameValleyXpSection />
          <HoundGameNeighborsSection />
          <HoundGameBossSection />
        </>
      )}
      {pill === 'rewards' && (
        <>
          <CoinsSection />
          <ShopSection />
          <GearSection />
        </>
      )}
      {pill === 'social' && (
        <>
          <HoundGameInvitesSection />
          <HoundGameCallsSection />
          <HoundGamePushesSection />
          <LiveSection />
        </>
      )}
      {pill === 'puzzles' && (
      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>Puzzles</Text>
        {data.levels.map((l) => (
          <Pressable key={l.id} style={styles.row} onPress={() => setDraft(draftOf(l))} accessibilityRole="button" accessibilityLabel={`Change ${l.name}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.level}>
                {l.enabled ? l.name : `${l.name} (off)`}
                {l.battle ? ' · battle' : ''}
              </Text>
              <Text style={styles.note}>
                {l.runs === 0
                  ? 'Today’s puzzle: not played yet'
                  : `Today’s puzzle: ${l.players} played · ${l.wins} of ${l.runs} won · average ${(l.avg ?? 0).toLocaleString()} · best ${(l.top ?? 0).toLocaleString()}`}
              </Text>
              {l.freeRuns > 0 && (
                <Text style={styles.note}>
                  {`Free play: ${l.freePlayers} played · ${l.freeRuns.toLocaleString()} rounds · best ${(l.freeTop ?? 0).toLocaleString()}`}
                </Text>
              )}
            </View>
            <Text style={styles.edit}>Edit ›</Text>
          </Pressable>
        ))}
        {!draft && (
          <Button
            label="Add a puzzle"
            small
            onPress={() =>
              setDraft({ id: '', name: '', sort: String(data.levels.length + 1), moves: '', maxScore: '25000', minSeconds: '8', seed: '', enabled: true, battle: false, isNew: true })
            }
          />
        )}
      </Card>
      )}
      {pill === 'puzzles' && draft && (
        <Card style={{ gap: 8 }} elevated={false}>
          <Text style={text.h4}>{draft.isNew ? 'New puzzle' : draft.name}</Text>
          {FIELDS.filter((f) => f.key !== 'id' || draft.isNew).map((f) => (
            <View key={f.key} style={styles.row}>
              <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
              <TextInput
                value={String(draft[f.key])}
                onChangeText={(t) => setDraft((d) => d && { ...d, [f.key]: f.words ? t : t.replace(/[^0-9]/g, '') })}
                keyboardType={f.words ? 'default' : 'numeric'}
                autoCapitalize={f.key === 'id' ? 'none' : 'sentences'}
                autoCorrect={false}
                style={[styles.input, f.words && { width: 150 }]}
                accessibilityLabel={f.label}
              />
            </View>
          ))}
          <View style={styles.row}>
            <Text style={[styles.statK, { flex: 1 }]}>On</Text>
            <Switch
              value={draft.enabled}
              onValueChange={(v) => setDraft((d) => d && { ...d, enabled: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          <View style={styles.row}>
            <Text style={[styles.statK, { flex: 1 }]}>A battle (won rounds pay battle points)</Text>
            <Switch
              value={draft.battle}
              onValueChange={(v) => setDraft((d) => d && { ...d, battle: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          <View style={styles.row}>
            <Button label={saving ? 'Saving…' : 'Save'} small disabled={saving || !draft.id || !draft.name || !draft.moves || !draft.maxScore} onPress={() => void save()} />
            <Pressable onPress={() => setDraft(null)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.edit}>Cancel</Text>
            </Pressable>
          </View>
        </Card>
      )}
    </View>
  );
}

// Paw Coins from the game (0488): off until switched on here. They go into the
// Prize Counter's wallet, never Bones.
const COIN_FIELDS: { key: keyof Omit<CoinDraft, 'enabled'>; label: string }[] = [
  { key: 'dailyPts', label: 'First win of each puzzle’s deal, a day' },
  { key: 'freePts', label: 'Each Free play win' },
  { key: 'findPts', label: 'Each find' },
  { key: 'findsDay', label: 'Finds that pay, a day' },
  { key: 'dayCap', label: 'Most in a day (all of the above)' },
  { key: 'firstPts', label: 'A puzzle’s first win ever (on top of the day’s most)' },
];

interface CoinDraft {
  enabled: boolean;
  dailyPts: string;
  freePts: string;
  findPts: string;
  findsDay: string;
  dayCap: string;
  firstPts: string;
}

const coinDraftOf = (c: HoundGameCoins): CoinDraft => ({
  enabled: c.enabled,
  dailyPts: String(c.dailyPts),
  freePts: String(c.freePts),
  findPts: String(c.findPts),
  findsDay: String(c.findsDay),
  dayCap: String(c.dayCap),
  firstPts: String(c.firstPts),
});

function CoinsSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [coins, setCoins] = useState<HoundGameCoins | null | undefined>(undefined);
  const [draft, setDraft] = useState<CoinDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameCoins()
      .then((c) => {
        setCoins(c);
        setDraft(c ? coinDraftOf(c) : null);
      })
      .catch(() => setCoins(null));
  }, []);
  useFocusEffect(load);

  if (coins === undefined) return null;
  if (!coins || !draft) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Paw Coins</Text>
        <Text style={styles.note}>Not on this server yet (run 0488).</Text>
      </Card>
    );
  }

  const save = async (next: CoinDraft) => {
    setSaving(true);
    try {
      await setHoundGameCoins({
        enabled: next.enabled,
        dailyPts: Number(next.dailyPts) || 0,
        freePts: Number(next.freePts) || 0,
        findPts: Number(next.findPts) || 0,
        findsDay: Number(next.findsDay) || 0,
        dayCap: Number(next.dayCap) || 0,
        firstPts: Number(next.firstPts) || 0,
      });
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const k = coins.byKind7d;
  const changed = JSON.stringify({ ...draft, enabled: coins.enabled }) !== JSON.stringify(coinDraftOf(coins));
  const stats: [string, string][] = [
    ['Paid · 7 days / ever', `${coins.paid7d.toLocaleString()} / ${coins.paid.toLocaleString()}`],
    ['People paid · 7 days / ever', `${coins.people7d} / ${coins.people}`],
    ['7 days: deals · Free play · finds · first wins', `${k.daily ?? 0} · ${k.free ?? 0} · ${k.find ?? 0} · ${k.first ?? 0}`],
    ['Days someone reached the most (7 days)', `${coins.capped7d}`],
    ['Spent at the Prize Counter by them', `${coins.spentByPlayers.toLocaleString()}`],
  ];

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Paw Coins</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>The game pays Paw Coins</Text>
        <Switch
          value={draft.enabled}
          disabled={saving}
          onValueChange={(v) => {
            const next = { ...draft, enabled: v };
            setDraft(next);
            void save(next);
          }}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      <Text style={styles.note}>Into the Prize Counter’s wallet, never Bones. A lost round pays nothing.</Text>
      {stats.map(([key, v]) => (
        <View key={key} style={styles.stat}>
          <Text style={styles.statK}>{key}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
      {COIN_FIELDS.map((f) => (
        <View key={f.key} style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
          <TextInput
            value={draft[f.key]}
            onChangeText={(t) => setDraft((d) => d && { ...d, [f.key]: t.replace(/[^0-9]/g, '') })}
            keyboardType="numeric"
            style={styles.input}
            accessibilityLabel={f.label}
          />
        </View>
      ))}
      {changed && <Button label={saving ? 'Saving…' : 'Save the numbers'} small disabled={saving} onPress={() => void save(draft)} />}
    </Card>
  );
}

// The trading post (0495): the game's shop of looks for Paw Coins, and a
// trade-in of a basket of finds for coins. Off until switched on here; the
// game's Paw Coins must be on too. Prices and the basket are examples to tune.
const SHOP_FIELDS: { key: 'tradeFinds' | 'tradePts' | 'tradesDay'; label: string }[] = [
  { key: 'tradeFinds', label: 'Finds in a basket' },
  { key: 'tradePts', label: 'Coins a basket pays' },
  { key: 'tradesDay', label: 'Baskets a day' },
];

function ShopSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [shop, setShop] = useState<HoundGameShop | null | undefined>(undefined);
  const [nums, setNums] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [newId, setNewId] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameShop()
      .then((c) => {
        setShop(c);
        if (c) {
          setNums({ tradeFinds: String(c.tradeFinds), tradePts: String(c.tradePts), tradesDay: String(c.tradesDay) });
          setPrices(Object.fromEntries(c.items.map((i) => [i.id, String(i.price)])));
        }
      })
      .catch(() => setShop(null));
  }, []);
  useFocusEffect(load);

  if (shop === undefined) return null;
  if (!shop) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Trading post</Text>
        <Text style={styles.note}>Not on this server yet (run 0495).</Text>
      </Card>
    );
  }

  const run = async (f: () => Promise<void>) => {
    setSaving(true);
    try {
      await f();
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const numsChanged = SHOP_FIELDS.some((f) => nums[f.key] !== String(shop[f.key]));
  const stats: [string, string][] = [
    ['Baskets · 7 days / ever', `${shop.trades7d.toLocaleString()} / ${shop.trades.toLocaleString()}`],
    ['Coins from baskets · 7 days / ever', `${shop.tradePaid7d.toLocaleString()} / ${shop.tradePaid.toLocaleString()}`],
    ['People who traded · 7 days / ever', `${shop.traders7d} / ${shop.traders}`],
    ['Days someone used every basket (7 days)', `${shop.basketCapped7d}`],
    ['Given: sticks · stones · shells', `${shop.gave.stick} · ${shop.gave.stone} · ${shop.gave.shell}`],
    ['Items sold · 7 days / ever', `${shop.sold7d} / ${shop.sold}`],
    ['Coins spent · 7 days / ever', `${shop.spent7d.toLocaleString()} / ${shop.spent.toLocaleString()}`],
    ['People who bought', `${shop.buyers}`],
  ];

  const addItem = () => {
    const id = newId.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,40}$/.test(id)) {
      Alert.alert('Not an id', 'Use a-z, 0-9, - or _ only, the game’s own id.');
      return;
    }
    void run(async () => {
      await setHoundGameShopItem(id, { price: Number(newPrice) || null, enabled: true, sort: shop.items.length + 1 });
      setNewId('');
      setNewPrice('');
    });
  };

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Trading post</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>The shop and the trade-in are open</Text>
        <Switch
          value={shop.enabled}
          disabled={saving}
          onValueChange={(v) => void run(() => setHoundGameShop({ enabled: v }))}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      <Text style={styles.note}>
        {shop.enabled && !shop.coinsOn
          ? 'Still closed in the game: turn on Paw Coins above too.'
          : 'The game’s own looks, never Kennel items or Bones. Baskets count in the day’s most.'}
      </Text>
      {stats.map(([key, v]) => (
        <View key={key} style={styles.stat}>
          <Text style={styles.statK}>{key}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
      {SHOP_FIELDS.map((f) => (
        <View key={f.key} style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
          <TextInput
            value={nums[f.key] ?? ''}
            onChangeText={(t) => setNums((n) => ({ ...n, [f.key]: t.replace(/[^0-9]/g, '') }))}
            keyboardType="numeric"
            style={styles.input}
            accessibilityLabel={f.label}
          />
        </View>
      ))}
      {numsChanged && (
        <Button
          label={saving ? 'Saving…' : 'Save the basket'}
          small
          disabled={saving}
          onPress={() =>
            void run(() =>
              setHoundGameShop({
                tradeFinds: Number(nums.tradeFinds) || 0,
                tradePts: Number(nums.tradePts) || 0,
                tradesDay: Number(nums.tradesDay) || 0,
              })
            )
          }
        />
      )}
      <Text style={[text.h4, { marginTop: 4 }]}>Items</Text>
      {shop.items.map((i) => {
        const typed = prices[i.id] ?? String(i.price);
        return (
          <View key={i.id} style={styles.row}>
            <Text style={[styles.statV, { flex: 1, textAlign: 'left' }, !i.enabled && { opacity: 0.45 }]}>
              {i.id} · {i.sold} sold
            </Text>
            <TextInput
              value={typed}
              onChangeText={(t) => setPrices((p) => ({ ...p, [i.id]: t.replace(/[^0-9]/g, '') }))}
              onEndEditing={() => {
                if (typed !== String(i.price) && Number(typed) > 0) void run(() => setHoundGameShopItem(i.id, { price: Number(typed) }));
              }}
              keyboardType="numeric"
              style={[styles.input, { width: 70 }]}
              accessibilityLabel={`${i.id} price in Paw Coins`}
            />
            <Switch
              value={i.enabled}
              disabled={saving}
              onValueChange={(v) => void run(() => setHoundGameShopItem(i.id, { enabled: v }))}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
              accessibilityLabel={`${i.id} in the shop`}
            />
          </View>
        );
      })}
      <Text style={styles.note}>Switched off, an item leaves the shop but stays with whoever has it.</Text>
      <View style={styles.row}>
        <TextInput
          value={newId}
          onChangeText={setNewId}
          placeholder="new-item-id"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { flex: 1, width: undefined, textAlign: 'left' }]}
          accessibilityLabel="New item's id"
        />
        <TextInput
          value={newPrice}
          onChangeText={(t) => setNewPrice(t.replace(/[^0-9]/g, ''))}
          placeholder="Price"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          keyboardType="numeric"
          style={[styles.input, { width: 70 }]}
          accessibilityLabel="New item's price"
        />
      </View>
      <Button label={saving ? 'Saving…' : 'Add the item'} small disabled={saving || !newId.trim() || !newPrice} onPress={addItem} />
    </Card>
  );
}

// Walking together (0490): friends' hounds walk round the game live. Only real
// friends (never the automatic first friend), neither blocking, both showing.
function LiveSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [live, setLive] = useState<HoundGameLive | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameLive()
      .then(setLive)
      .catch(() => setLive(null));
  }, []);
  useFocusEffect(load);

  if (live === undefined) return null;
  if (!live) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Walking together</Text>
        <Text style={styles.note}>Not on this server yet (run 0490).</Text>
      </Card>
    );
  }

  const save = async (enabled: boolean | null, defaultShow: boolean | null) => {
    setSaving(true);
    try {
      await setHoundGameLive(enabled, defaultShow);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const stats: [string, string][] = [
    ['Walking now · today · 7 days', `${live.liveNow} · ${live.liveToday} · ${live.live7d}`],
    ['Ever walked with friends', `${live.tried} of ${live.players}`],
    ['Have a friend they can see', `${live.withAFriend}`],
    ['Hidden · hid this week', `${live.hidden} · ${live.hid7d}`],
    ['Chose to show', `${live.shownByChoice}`],
  ];
  const sw = (value: boolean, onChange: (v: boolean) => void) => (
    <Switch
      value={value}
      disabled={saving}
      onValueChange={onChange}
      trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
      ios_backgroundColor={withAlpha(colors.text, 0.3)}
    />
  );

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Walking together</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Friends see each other’s hounds live</Text>
        {sw(live.enabled, (v) => void save(v, null))}
      </View>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>A new player shows to friends until they hide</Text>
        {sw(live.defaultShow, (v) => void save(null, v))}
      </View>
      <Text style={styles.note}>
        Real friends only, never the automatic first friend or anyone blocked. Only where a hound is in the game, no
        words and no real-world place.
      </Text>
      {stats.map(([key, v]) => (
        <View key={key} style={styles.stat}>
          <Text style={styles.statK}>{key}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
    </Card>
  );
}

// Battle gear in Hound (0500): a piece made in the game is the player's in the
// Kennel too (never sold), and one put on in the game is worn in Hound, in place
// of what was in that slot until it comes off.
function GearSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [g, setG] = useState<HoundGameGear | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameGear()
      .then(setG)
      .catch(() => setG(null));
  }, []);
  useFocusEffect(load);

  if (g === undefined) return null;
  if (!g) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Battle gear in Hound</Text>
        <Text style={styles.note}>Not on this server yet (run 0500, after the app update that draws the gear).</Text>
      </Card>
    );
  }

  const save = async (enabled: boolean) => {
    setSaving(true);
    try {
      await setHoundGameGear(enabled);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Battle gear in Hound</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Gear made in the game shows on the hound in Hound</Text>
        <Switch
          value={g.enabled}
          disabled={saving}
          onValueChange={(v) => void save(v)}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      <Text style={styles.note}>
        A piece put on in the game takes that slot's place in the Kennel; the Kennel item goes back on when it comes off.
        Never sold for Bones. Test accounts left out.
      </Text>
      <View style={styles.stat}>
        <Text style={styles.statK}>Own any piece · wearing one now</Text>
        <Text style={styles.statV}>{`${g.owners} · ${g.wearing}`}</Text>
      </View>
      {g.items.map((i) => (
        <View key={i.id} style={styles.stat}>
          <Text style={styles.statK}>{i.name}</Text>
          <Text style={styles.statV}>{`${i.owners} own · ${i.wearing} wearing${i.fromGame ? ` (${i.fromGame} from the game)` : ''}`}</Text>
        </View>
      ))}
    </Card>
  );
}

// Saved games (0497): each account's progress, kept by the game. Read only.
function SavesSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [s, setS] = useState<HoundGameSaves | null | undefined>(undefined);

  const load = useCallback(() => {
    getHoundGameSaves()
      .then(setS)
      .catch(() => setS(null));
  }, []);
  useFocusEffect(load);

  if (s === undefined) return null;
  if (!s) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Saved games</Text>
        <Text style={styles.note}>Not on this server yet (run 0497).</Text>
      </Card>
    );
  }
  const kb = (b: number) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);
  const stats: [string, string][] = [
    ['Accounts with a save', `${s.accounts}`],
    ['Saved today · 7 days', `${s.savedToday} · ${s.saved7d}`],
    ['Saves today · 7 days', `${s.savesToday} · ${s.saves7d}`],
    ['Average size · biggest', `${kb(s.avgBytes)} · ${kb(s.maxBytes)}`],
    ['Out of date (another phone saved first), 7 days', `${s.conflicts7d}`],
    ['Too big (over 64 KB), 7 days', `${s.tooBig7d}`],
    ['Past 600 a day, 7 days', `${s.limited7d} · ${s.limitedPeople7d} people`],
  ];
  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Saved games</Text>
      <Text style={styles.note}>Each player’s progress kept with their account. Days are UTC.</Text>
      {stats.map(([key, v]) => (
        <View key={key} style={styles.stat}>
          <Text style={styles.statK}>{key}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
    </Card>
  );
}

// Valley level (0494): the game's own level from its progress (puzzles won,
// places, builds, keepsakes), sending Hound XP once a level while it's on.
function ValleySection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [v, setV] = useState<HoundGameValley | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameValley()
      .then(setV)
      .catch(() => setV(null));
  }, []);
  useFocusEffect(load);

  if (v === undefined) return null;
  if (!v) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Valley level</Text>
        <Text style={styles.note}>Not on this server yet (run 0494).</Text>
      </Card>
    );
  }

  const save = async (on: boolean) => {
    setSaving(true);
    try {
      await setHoundGameValley(on, null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const pts = Object.entries(v.points7d)
    .map(([k, n]) => `${k.replace('_', ' ')} ${n}`)
    .join(' · ');
  const stats: [string, string][] = [
    ['Players with a Valley level', `${v.players}`],
    ['Top · average level', `${v.topLevel} · ${v.avgLevel}`],
    ['XP sent to Hound (7 days · ever)', `${v.xpSent7d.toLocaleString()} · ${v.xpSent.toLocaleString()}`],
    ['People sent XP this week', `${v.peopleSent7d}`],
    ['Points this week', pts || 'none'],
    ...(v.battlePts == null
      ? []
      : ([
          ['Battle points this week (rounds · people)', `${v.battle7d.toLocaleString()} (${v.battleRounds7d} · ${v.battlePeople7d})`],
          ['Deeper room wins this week (people)', `${v.deeper7d} (${v.deeperPeople7d})`],
          ['Battle puzzles', v.battleIds.join(', ') || 'none'],
          ...(v.heldLevels > 0 ? ([['Levels held (reached with battle points)', `${v.heldLevels}`]] as [string, string][]) : []),
        ] as [string, string][])),
    ['Ids on the list (on)', `${v.ids.length} (${v.ids.filter((i) => i.enabled).length})`],
  ];

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Valley level</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Send Hound {v.xpPerLevel} XP × each Valley level reached</Text>
        <Switch
          value={v.xpEnabled}
          disabled={saving}
          onValueChange={(on) => void save(on)}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      <Text style={styles.note}>
        Levels reached while it’s off send nothing, then or later. Extras stop at {v.dailyCap} points a day, new places
        and builds at {v.marksCap}.
      </Text>
      {stats.map(([key, val]) => (
        <View key={key} style={styles.stat}>
          <Text style={styles.statK}>{key}</Text>
          <Text style={styles.statV}>{val}</Text>
        </View>
      ))}
      {v.battlePts != null && !v.big && <BattleNumbers v={v} onChanged={load} />}
      <ValleyIds ids={v.ids} onChanged={load} />
    </Card>
  );
}

// Battle points (0499): a battle puzzle's won round pays this, to the day's
// most, then the after amount a round. Outside the extras' daily cap.
const BATTLE_FIELDS: { key: 'battle_pts' | 'battle_cap' | 'battle_after'; label: string }[] = [
  { key: 'battle_pts', label: 'A won battle round' },
  { key: 'battle_cap', label: 'Battle points a day at that rate' },
  { key: 'battle_after', label: 'Each round after that' },
];

function BattleNumbers({ v, onChanged }: { v: HoundGameValley; onChanged: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const now = { battle_pts: String(v.battlePts ?? 0), battle_cap: String(v.battleCap), battle_after: String(v.battleAfter) };
  const [draft, setDraft] = useState(now);
  const [saving, setSaving] = useState(false);
  const changed = BATTLE_FIELDS.some((f) => draft[f.key] !== now[f.key]);

  const save = async (numbers: ValleyNumbers) => {
    setSaving(true);
    try {
      await setHoundGameValley(null, null, numbers);
      onChanged();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      {BATTLE_FIELDS.map((f) => (
        <View key={f.key} style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
          <TextInput
            value={draft[f.key]}
            onChangeText={(t) => setDraft((d) => ({ ...d, [f.key]: t.replace(/[^0-9]/g, '') }))}
            keyboardType="numeric"
            style={styles.input}
            accessibilityLabel={f.label}
          />
        </View>
      ))}
      {changed && (
        <Button
          label={saving ? 'Saving…' : 'Save battle points'}
          small
          disabled={saving || BATTLE_FIELDS.some((f) => draft[f.key] === '')}
          onPress={() =>
            void save({
              battle_pts: Number(draft.battle_pts),
              battle_cap: Number(draft.battle_cap),
              battle_after: Number(draft.battle_after),
            })
          }
        />
      )}
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Levels reached with battle points send Hound XP</Text>
        <Switch
          value={v.battleXp}
          disabled={saving}
          onValueChange={(on) => void save({ battle_xp: on })}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      {!v.battleXp && (
        <Text style={styles.note}>Off, a level only battle points reach waits, and sends its XP once other points reach it.</Text>
      )}
    </View>
  );
}

const VALLEY_KINDS: { kind: ValleyKind; label: string }[] = [
  { kind: 'place', label: 'Places' },
  { kind: 'doghouse', label: 'Doghouse steps' },
  { kind: 'build', label: 'Builds' },
  { kind: 'keepsake', label: 'Keepsakes' },
];

// The ids the game may mark for Valley points (0494's game.valley_ids), by
// kind. Several can be pasted at once (spaces, commas or new lines). Taking one
// off stops new marks only: points already earned from it stay.
function ValleyIds({ ids, onChanged }: { ids: HoundGameValley['ids']; onChanged: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [kind, setKind] = useState<ValleyKind>('place');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const list = [...new Set(typed.toLowerCase().split(/[\s,]+/).filter(Boolean))];
    const bad = list.filter((id) => !/^[a-z0-9_-]{1,40}$/.test(id));
    if (bad.length) {
      Alert.alert('Not an id', `${bad.join(', ')}: use a-z, 0-9, - or _ only.`);
      return;
    }
    setBusy(true);
    try {
      for (const id of list) await setHoundGameValleyId(id, kind, true);
      setTyped('');
      onChanged();
    } catch (e) {
      Alert.alert('Couldn’t add', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const flip = async (id: string, k: ValleyKind, on: boolean) => {
    setBusy(true);
    try {
      await setHoundGameValleyId(id, k, on);
      onChanged();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string, k: ValleyKind) =>
    Alert.alert(`Take ${id} off?`, 'The game can’t earn points for it any more. Points already earned stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take it off', style: 'destructive', onPress: () => void flip(id, k, false) },
    ]);

  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <Text style={text.h4}>Ids the game can mark</Text>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        {VALLEY_KINDS.map((k) => (
          <Pressable
            key={k.kind}
            onPress={() => setKind(k.kind)}
            accessibilityRole="button"
            accessibilityState={{ selected: kind === k.kind }}
            style={[styles.kindChip, kind === k.kind && { backgroundColor: colors.accent, borderColor: colors.accent }]}
          >
            <Text style={[styles.kindChipText, kind === k.kind && { color: '#fff' }]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={typed}
        onChangeText={setTyped}
        placeholder="orchard-gate, orchard-barn"
        placeholderTextColor={withAlpha(colors.text, 0.4)}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        style={[styles.input, { width: '100%', textAlign: 'left', minHeight: 40 }]}
        accessibilityLabel="Ids to add"
      />
      <Button
        label={busy ? 'Saving…' : `Add to ${VALLEY_KINDS.find((k) => k.kind === kind)?.label.toLowerCase()}`}
        small
        disabled={busy || !typed.trim()}
        onPress={() => void add()}
      />
      {VALLEY_KINDS.map((k) => {
        const rows = ids.filter((i) => i.kind === k.kind);
        if (!rows.length) return null;
        return (
          <View key={k.kind} style={{ gap: 4 }}>
            <Text style={styles.statK}>{k.label}</Text>
            {rows.map((i) => (
              <View key={i.id} style={styles.row}>
                <Text style={[styles.statV, { flex: 1, textAlign: 'left' }, !i.enabled && { opacity: 0.45 }]}>
                  {i.enabled ? i.id : `${i.id} (off)`}
                </Text>
                <Pressable
                  onPress={() => (i.enabled ? remove(i.id, k.kind) : void flip(i.id, k.kind, true))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={i.enabled ? `Take ${i.id} off` : `Put ${i.id} back`}
                  hitSlop={8}
                >
                  <Text style={styles.edit}>{i.enabled ? 'Remove' : 'Put back'}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    level: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    edit: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent },
    stat: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    kindChip: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.2), borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
    kindChipText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    statV: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1, textAlign: 'right' },
    input: {
      width: 90,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
      textAlign: 'right',
    },
  });
}
