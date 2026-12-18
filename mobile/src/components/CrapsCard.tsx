import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { ordinal } from '../challenges/lanesApi';
import { getCrapsBoard, type CrapsBoard, type CrapsPrizes, type CrapsState } from '../challenges/crapsApi';
import { levelName } from '../craps/rules';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { AroundYou, GameHero, RulesFold } from './picture/PictureFirst';
import { GameBoardSheet } from './GameBoard';

// Hound Craps on the challenge's page (0417), picture first: your place big
// with the chips you've won, your level and today's chips, the rules folded,
// and the board's top. Once it's over, the podium with Bones and Paw Coins.
// "Play Craps" is pinned to the page; an older build is offered the update
// (3D only).

export function crapsPrizeRows(p: CrapsPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  return rows;
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString()}`;

export function CrapsCard({ challengeId, state, onPlay, onPrizes }: { challengeId: string; state: CrapsState | null; onPlay: () => void; onPrizes?: (p: CrapsPrizes) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const [board, setBoard] = useState<CrapsBoard | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);

  useEffect(() => {
    let live = true;
    getCrapsBoard(challengeId, 'top')
      .then((b) => live && setBoard(b))
      .catch(() => live && setBoard(null));
    return () => {
      live = false;
    };
  }, [challengeId, state?.net, state?.rolls]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const canPlay = !!state?.joined && !!state?.canPlay;
  // A friends' table (0418): the shooter's roll, or a seat to bet from.
  const ft = state?.friendsTable && state.friendsTable.seats.length > 1 ? state.friendsTable : null;
  const playLabel = ft ? (ft.isShooter ? 'Your roll 🎲' : 'Go to the table 🎲') : 'Play Craps 🎲';
  const action = canPlay ? (HAS_3D ? { label: playLabel, onPress: onPlay } : { label: 'Update Hound to play', onPress: () => void openStoreForUpdate() }) : null;
  const pinned = usePinnedAction(action);
  const final = board?.status === 'final' || !!state?.over;
  const podium = final && board ? board.podium.slice(0, 3) : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {final && podium.length > 0 && (
        <View style={styles.podium}>
          {[1, 0, 2].map((k) => {
            const p = podium[k];
            if (!p) return <View key={k} style={{ flex: 1 }} />;
            const champ = k === 0;
            return (
              <View key={p.userId} style={[styles.step, champ && styles.stepChamp, { minHeight: champ ? 128 : k === 1 ? 112 : 100 }]}>
                {champ && <Text style={styles.champ}>CHAMPION</Text>}
                <Avatar initials={p.initials} tint={TINT_N} size={champ ? 42 : 34} fontSize={champ ? 14 : 12} iconId={p.iconId} />
                <Text style={styles.stepName} numberOfLines={1}>
                  {p.name.split(' ')[0]}
                </Text>
                <Text style={styles.stepScore}>
                  {p.tied ? `T${p.place}` : ordinal(p.place)} · {signed(p.net)}
                </Text>
                {p.bones > 0 && <Text style={styles.stepScore}>{p.bones.toLocaleString()} {currency}</Text>}
                {p.coins > 0 && <Text style={styles.stepScore}>{p.coins.toLocaleString()} Paw Coins</Text>}
              </View>
            );
          })}
        </View>
      )}

      {state && state.joined ? (
        <>
          <GameHero place={state.place} of={state.players} score={state.rolls > 0 ? signed(state.net) : null} unit="chips won" empty="No rolls yet">
            <Text style={styles.line}>
              {state.options.bets === 'any' ? 'Any bet: the whole table' : `Level ${state.level} · ${levelName(state.level)}`} · {state.chips.toLocaleString()} chips
            </Text>
          </GameHero>
          {ft && !state.over && (
            <View style={styles.tableRow}>
              {ft.seats.map((x) => (
                <View key={x.userId}>
                  <Avatar initials={x.initials} tint={x.isMe ? TINT_A : TINT_N} size={26} fontSize={10} iconId={x.iconId} />
                  {x.isShooter && <Text style={styles.dice}>🎲</Text>}
                </View>
              ))}
              <Text style={styles.line} numberOfLines={2}>
                {ft.isShooter ? 'You have the dice' : `${ft.shooter?.name.split(' ')[0] ?? 'The shooter'} has the dice`} · {ft.seats.length} at the table
              </Text>
            </View>
          )}
          {state.over && board?.myPrizes && (board.myPrizes.bones > 0 || board.myPrizes.coins > 0) && (
            <Text style={[styles.pill, styles.pillGood]}>
              {[board.myPrizes.bones > 0 ? `+${board.myPrizes.bones.toLocaleString()} ${currency}` : '', board.myPrizes.coins > 0 ? `+${board.myPrizes.coins.toLocaleString()} Paw Coins` : '']
                .filter(Boolean)
                .join(' · ')}{' '}
              for {board.myPrizes.place ? ordinal(board.myPrizes.place) : 'your place'}
            </Text>
          )}
          {!state.over && (
            <RulesFold>
              {`${state.options.chipsMode === 'day' ? 'A fresh stack of chips each morning' : `One bankroll for the whole game${state.options.topUp > 0 ? `, topped up to ${state.options.topUp} each morning` : ''}`}, and every ${state.mpPer.toLocaleString()} ${sw} today adds ${state.mpChipsPer} more. Out of chips? Each ${state.mpPer.toLocaleString()} ${sw} buys ${state.rebuyChips}. ${state.perks.windNeed.toLocaleString()} cardio ${sw} give Second wind (one seven-out a day keeps your Pass Line), ${state.perks.rollerNeed.toLocaleString()} strength High roller (bigger Odds and table limit). The board ranks the chips you've won. ${state.options.bets === 'any' ? 'Every bet is open in this game.' : 'Each new Craps game you join opens more of the table.'} Chips only: nothing here takes Bones or money.`}
            </RulesFold>
          )}
          {board && board.rows.length > 0 && (
            <View style={{ gap: 4 }}>
              <AroundYou
                rows={board.rows}
                isMe={(r) => r.isMe}
                keyOf={(r) => r.userId}
                render={(r) => (
                  <View style={[styles.row, r.isMe && styles.rowMe]}>
                    <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
                    <Avatar initials={r.initials} tint={r.isMe ? TINT_A : TINT_N} size={24} fontSize={10} iconId={r.iconId} />
                    <Text style={styles.name} numberOfLines={1}>
                      {r.isMe ? 'You' : r.name}
                    </Text>
                    {r.rolls > 0 ? (
                      <Text style={[styles.net, { color: r.net >= 0 ? colors.green : colors.amber }]}>{signed(r.net)}</Text>
                    ) : (
                      <Text style={styles.line}>No rolls yet</Text>
                    )}
                  </View>
                )}
              />
              <Pressable onPress={() => setBoardOpen(true)} hitSlop={8} accessibilityRole="button" style={styles.boardLink}>
                <Text style={styles.boardLinkText}>Board: Top, Friends, Your club ›</Text>
              </Pressable>
            </View>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to get a stack of chips and a seat at the table.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}

      {state && action && !pinned && (
        <Pressable onPress={action.onPress} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>{action.label}</Text>
        </Pressable>
      )}
      <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="craps" challengeId={challengeId} title="Hound Craps" refreshKey={state?.net} />
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13.5, color: withAlpha(colors.text, 0.75) },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.75), flexShrink: 1 },
    tableRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dice: { position: 'absolute', right: -6, top: -6, fontSize: 12 },
    pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: 'hidden', fontSize: 13, fontFamily: font.headingSemibold },
    pillGood: { backgroundColor: withAlpha(colors.green, 0.18), color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 8 },
    rowMe: { backgroundColor: withAlpha(colors.accent, 0.12) },
    pos: { width: 26, fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    net: { fontSize: 14, fontFamily: font.headingSemibold },
    boardLink: { alignSelf: 'flex-start', paddingTop: 4 },
    boardLinkText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    play: { minHeight: 48, borderRadius: 14, backgroundColor: '#f08a24', alignItems: 'center', justifyContent: 'center' },
    playText: { color: '#1b1d29', fontFamily: font.headingSemibold, fontSize: 16 },
    podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    step: { flex: 1, alignItems: 'center', gap: 4, padding: 8, borderRadius: 14, backgroundColor: withAlpha(colors.text, 0.06) },
    stepChamp: { backgroundColor: withAlpha(colors.amber, 0.18) },
    champ: { fontSize: 10, letterSpacing: 1, fontFamily: font.headingSemibold, color: colors.amber },
    stepName: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    stepScore: { fontSize: 11.5, color: withAlpha(colors.text, 0.7) },
  });
}
