import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { BoneIcon, TimerIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { TileSheet } from '../home/TodayTiles';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { PersonAvatar } from './FastingParts';
import { clockText, planLabel } from './fasting';
import { getClubFastPreview, getMyFasting, hoursSince, joinFastPack, startClubFast, type ClubFastPreview, type MyFasting } from './fastingApi';

// Fast with the club (0507, FC3): who'll be asked (the club's members who
// can fast; anyone who can't simply isn't listed), who of them is fasting
// already (they join with the fast they're on), the club's Bones rule,
// and your plan. Today's club fast, if someone started one, is joined
// instead.
export function ClubFastSheet({ clubId, onClose, onOpenPack }: { clubId: string; onClose: () => void; onOpenPack: (packId: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [prev, setPrev] = useState<ClubFastPreview | null>(null);
  const [me, setMe] = useState<MyFasting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([getClubFastPreview(clubId), getMyFasting()])
      .then(([p, m]) => {
        setPrev(p);
        setMe(m);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load the club.'));
  }, [clubId]);

  const open = me?.open ?? null;
  const plan = me?.planHours ?? 16;
  const already = (prev?.people ?? []).filter((p) => p.fast);
  const today = prev?.today ?? null;

  const go = async (fn: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      const packId = await fn();
      onClose();
      onOpenPack(packId);
    } catch (e) {
      Alert.alert('Fast with the club', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <TileSheet title="Fast with the club" onClose={onClose}>
      {error ? (
        <Text style={styles.small}>{error}</Text>
      ) : !prev || !me ? (
        <ActivityIndicator color={colors.accent} />
      ) : today ? (
        // Someone started today's already: join it, or open it.
        <View style={{ gap: 12 }}>
          <View style={styles.row}>
            <PersonAvatar p={today.from} size={36} />
            <Text style={[styles.body, { flex: 1 }]}>
              <Text style={styles.strong}>{today.from.name}</Text> started today’s club fast · {today.joined} in
            </Text>
          </View>
          {today.mine === 'joined' ? (
            <Button label="Open the club fast" variant="primary" block onPress={() => go(async () => today.packId)} />
          ) : today.mine === 'invited' && !open?.packId ? (
            <Button
              label={open ? 'Join with the fast you’re on' : `Join on ${planLabel(plan)}`}
              variant="primary"
              block
              disabled={busy}
              onPress={() => go(async () => (await joinFastPack(today.packId, plan, null), today.packId))}
            />
          ) : (
            <Text style={styles.small}>One club fast a day. The next one can start tomorrow.</Text>
          )}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={styles.small}>{prev.name} · each of you fasts your own plan.</Text>
          <Text style={styles.label}>ASKING {prev.people.length}</Text>
          <View style={styles.faces}>
            {prev.people.slice(0, 24).map((p) => (
              <PersonAvatar key={p.id} p={p} size={34} />
            ))}
            {prev.people.length > 24 && <Text style={styles.small}>+{prev.people.length - 24}</Text>}
          </View>
          {already.length > 0 && (
            <View style={[styles.note, { backgroundColor: withAlpha(colors.amber, 0.12) }]}>
              <TimerIcon size={18} color={colors.amber} weight="fill" />
              <Text style={[styles.small, { flex: 1, color: colors.text }]}>
                {already
                  .slice(0, 3)
                  .map((p) => `${p.name} (${clockText(hoursSince(p.fast!.startedAt))} in)`)
                  .join(', ')}
                {already.length > 3 ? ` and ${already.length - 3} more` : ''} {already.length === 1 ? 'is' : 'are'} fasting already. They join with the fast they’re on.
              </Text>
            </View>
          )}
          <View style={[styles.note, { backgroundColor: withAlpha(colors.green, 0.12) }]}>
            <BoneIcon size={18} color={colors.green} weight="fill" />
            <Text style={[styles.small, { flex: 1, color: colors.text }]}>
              Everyone who ends on plan gets {prev.bonus} Bones, once 2 of you make it. One miss doesn’t cost the rest.
            </Text>
          </View>
          <Text style={styles.label}>YOUR FAST</Text>
          <Text style={styles.body}>
            {open ? `Your fast, ${clockText(hoursSince(open.startedAt))} in, becomes the club’s.` : `${planLabel(plan)}, starting now. Change your plan on Fasting.`}
          </Text>
          {open?.packId ? (
            <Text style={styles.small}>You’re in a pack fast already. Start the club’s with your next fast.</Text>
          ) : (
            <Button
              label={busy ? 'Starting…' : `Start and ask the club`}
              variant="primary"
              block
              disabled={busy || prev.people.length === 0}
              onPress={() => go(async () => (await startClubFast(clubId, open?.goalHours ?? plan, null)).packId)}
            />
          )}
        </View>
      )}
    </TileSheet>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    faces: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
    note: { flexDirection: 'row', gap: 8, borderRadius: 12, padding: 10, alignItems: 'flex-start' },
    label: { fontFamily: font.headingSemibold, fontSize: 12, letterSpacing: 0.6, color: withAlpha(colors.text, 0.6) },
    body: { fontFamily: font.body, fontSize: 15, color: colors.text },
    strong: { fontFamily: font.headingSemibold, color: colors.text },
    small: { fontFamily: font.body, fontSize: 13.5, color: withAlpha(colors.text, 0.7), lineHeight: 19 },
  });
}
