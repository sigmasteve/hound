import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { usePinnedAction } from './PinnedAction';
import { TEAM_COLOR, ordinal, teamName, winName, type SlotTeam } from '../challenges/slots';
import { slotsWaiting, type SlotsGame } from '../challenges/slotsApi';
import { SlotsHowItWorks, SlotsMachinePicture } from './SlotsPromo';
import { getPrizeCounter, type PrizeCounter } from '../kennel/prizeCounterApi';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Paw Slots on the challenge page (0242), picture first (components/
// picture/PictureFirst.tsx): your place and Paw Coins big, today's spins as
// boxes, the machine, the prize pool and what each place (or team) would
// win, the rules folded, the standings around you (or the teams and your
// pack), and today's big wins. The machine is SlotsScreen; "Play · N spins
// ready" pins to the bottom of the page.
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// Today's spins as boxes (18 at most): spun, ready, then one locked while
// more Move points would open another. Past 18, the spun ones give way.
function slotsPips(g: SlotsGame): Pip[] {
  const lock = g.today.nextAt != null ? 1 : 0;
  const ready = Math.min(g.today.left, 18 - lock);
  const done = Math.min(g.today.used, 18 - lock - ready);
  return [
    ...Array.from({ length: done }, (): Pip => ({ state: 'done' })),
    ...Array.from({ length: ready }, (): Pip => ({ state: 'ready' })),
    ...Array.from({ length: lock }, (): Pip => ({ state: 'lock' })),
  ];
}

export function SlotsCard({
  challengeId,
  game,
  onPlay,
  onOpenPrizes,
  isGlobal,
}: {
  challengeId: string;
  game: SlotsGame | null;
  onPlay: () => void;
  // Paw Coins go to the Prize Counter's wallet from a Global only (0347).
  isGlobal: boolean;
  // Over: the Kennel's Prize Counter, where the coins went (0243).
  onOpenPrizes: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const ready = slotsWaiting(game);
  const [picW, setPicW] = useState(0);
  // Over: the wallet, and whether this one's coins are in it yet.
  const [wallet, setWallet] = useState<PrizeCounter | null>(null);
  const over = !!game?.over;
  useEffect(() => {
    if (!over) return;
    getPrizeCounter()
      .then(setWallet)
      .catch(() => {});
  }, [over]);
  const live = !!game && !game.over && game.dayNo >= 1 && game.dayNo <= game.days;
  const myTeam = game?.teamBoard.find((t) => t.mine) ?? null;

  const pinned = usePinnedAction(ready > 0 ? { label: `Play · ${ready} ${ready === 1 ? 'spin' : 'spins'} ready`, onPress: onPlay } : null);

  if (!game) {
    return (
      <Card style={{ gap: 8 }} elevated={false}>
        <ActivityIndicator color={colors.accent} />
      </Card>
    );
  }

  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const team = game.teams >= 2;
  const p = game.prizes;
  // Under 11 hounds the server shares the pool among the places there
  // are; until it's over, show the ladder it's built for.
  const full = !team && game.players < 11 && !game.over;
  const places = full ? [30, 18, 12, 4, 4, 4, 4, 4, 4, 4].map((w) => Math.floor((game.pool * w) / 100)) : p.places;
  const rest = full ? Math.floor((game.pool * 12) / 100) : p.rest;
  const ladder = team
    ? game.teamPrizes.map((b, i) => ({ place: `${ordinal(i + 1).toUpperCase()} TEAM`, bones: b })).filter((x, i) => i < 3 || x.bones > 0)
    : [
        ...places.slice(0, 3).map((b, i) => ({ place: ordinal(i + 1).toUpperCase(), bones: b })),
        ...(places.length > 3 ? [{ place: places.length > 4 ? `4TH–${ordinal(places.length).toUpperCase()}` : '4TH', bones: places[3] }] : []),
      ];
  // A pack game's Bones: the team's prize split by each hound's share of
  // the team's Paw Coins, at least the finishing minimum for spinning on
  // enough days (slots_payout's rule). Bones and Paw Coins are separate:
  // the coins go to the wallet whole, these Bones come on top.
  const myShare =
    team && myTeam && game.me.joined && game.me.spinDays > 0
      ? Math.max(
          game.me.spinDays >= Math.min(game.settings.finishDays, game.days) ? p.restMin : 0,
          myTeam.total > 0 ? Math.floor((myTeam.bones * game.me.coins) / myTeam.total) : 0,
        )
      : null;
  const arrives = arrivalText(game.endsAt);
  const note = team
    ? `Teams are ranked by Paw Coins per hound, so a small team can win. A team’s Bones are split by what each hound won. Anyone who spins on ${game.settings.finishDays} days gets at least ${p.restMin}.`
    : full
      ? `With 11 or more hounds, and ${fmt(rest ?? 0)} more shared by everyone else who spins on ${game.settings.finishDays} days. With fewer, the whole pool goes to the places there are. Paw Coins never turn into Bones: only your place counts.`
      : rest != null
      ? `${fmt(rest)} more shared by everyone else who spins on ${game.settings.finishDays} days (at least ${p.restMin} each). Paw Coins never turn into Bones: only your place counts.`
      : `Paid by place when it ends. Paw Coins never turn into Bones: only your place counts.`;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {game.me.joined ? (
        <GameHero
          place={team ? (myTeam?.rank ?? null) : game.me.coins > 0 || game.me.presses > 0 ? game.me.rank : null}
          of={team ? game.teams : game.players}
          score={game.me.coins > 0 || game.me.presses > 0 ? fmt(game.me.coins) : null}
          unit="Paw Coins"
          empty={game.dayNo < 1 ? 'Starts soon' : 'Not yet'}
          label={live ? (team && myTeam ? `TODAY’S SPINS · THE ${teamName(game.me.team).toUpperCase()}` : 'TODAY’S SPINS') : game.over ? 'FINAL' : undefined}
          right={live ? (game.today.nextAt != null ? `next: ${fmt(Math.max(0, game.today.nextAt - game.today.steps))} to go` : game.today.left > 18 ? `${game.today.left} left` : null) : null}
        >
          {live && slotsPips(game).length > 0 && <TodayPips kind="boxes" pips={slotsPips(game)} />}
        </GameHero>
      ) : (
        <Text style={styles.small}>{game.over ? 'It’s over: final standings.' : 'Join to spin for Paw Coins.'}</Text>
      )}

      <Pressable
        onPress={onPlay}
        disabled={!(live && game.me.joined)}
        onLayout={(e) => setPicW(Math.round(e.nativeEvent.layout.width))}
        style={{ alignItems: 'center' }}
        accessibilityRole="button"
        accessibilityLabel="The Paw Slots machine"
      >
        {picW > 0 && <SlotsMachinePicture width={Math.min(picW, 420)} />}
      </Pressable>


      {isGlobal && game.over && game.me.joined && game.me.coins > 0 && (() => {
        const credit = wallet?.credits.find((c) => c.challengeId === challengeId);
        return (
          <View style={styles.walletBox}>
            <Text style={styles.walletKicker}>YOUR COINS KEEP GOING</Text>
            <Text style={styles.walletHead}>
              {credit ? `${fmt(credit.amount)} Paw Coins went to your wallet` : `${fmt(game.me.coins)} Paw Coins go to your wallet`}
            </Text>
            <Text style={styles.walletSub}>
              {credit
                ? `Wallet: ${fmt(wallet?.balance ?? 0)}.`
                : `${arrives}${myShare ? `, with your ${fmt(myShare)} Bones` : ''}.`}
            </Text>
            <Pressable onPress={onOpenPrizes} style={styles.walletBtn} accessibilityRole="button">
              <Text style={styles.walletBtnText}>Open the Prize Counter</Text>
            </Pressable>
          </View>
        );
      })()}

      <View style={styles.prize}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={styles.pool}>{fmt(game.pool)} Bones</Text>
          <Text style={styles.prizeSub}>prize pool</Text>
        </View>
        <View style={styles.ladder}>
          {ladder.map((l) => (
            <View key={l.place} style={styles.rung}>
              <Text style={styles.rungPlace}>{l.place}</Text>
              <Text style={styles.rungBones}>{fmt(l.bones)}</Text>
            </View>
          ))}
        </View>
      </View>

      {!game.over && (
        <RulesFold>
          <View style={{ gap: 10 }}>
            <SlotsHowItWorks pool={game.pool} />
            <Text style={styles.prizeNote}>{note}</Text>
          </View>
        </RulesFold>
      )}

      {!team && (
        <View style={styles.table}>
          <View style={styles.thead}>
            <Text style={[styles.th, { width: 34 }]}>#</Text>
            <Text style={[styles.th, { flex: 1 }]}>HOUND</Text>
            <Text style={[styles.th, { width: 78, textAlign: 'right' }]}>COINS</Text>
            <Text style={[styles.th, { width: 56, textAlign: 'right' }]}>BONES</Text>
          </View>
          <AroundYou
            rows={game.board}
            isMe={(r) => r.me}
            keyOf={(r) => r.userId}
            render={(r) => {
              const bones = !r.played ? '' : r.rank <= places.length ? fmt(places[r.rank - 1]) : rest != null ? `${p.restMin}+` : '';
              return (
                <View style={[styles.tr, r.me && styles.trMe]}>
                  <Text style={[styles.td, { width: 34, color: withAlpha(colors.text, 0.6) }]}>
                    {r.played ? `${r.tied ? 'T' : ''}${r.rank}` : '–'}
                  </Text>
                  <Text style={[styles.td, { flex: 1 }]} numberOfLines={1}>
                    {r.me ? 'You' : r.name}
                  </Text>
                  <Text style={[styles.td, { width: 78, textAlign: 'right' }, !r.played && { color: withAlpha(colors.text, 0.5), fontSize: 12 }]}>
                    {r.played ? fmt(r.coins) : 'Not yet'}
                  </Text>
                  <Text style={[styles.td, styles.bones, { width: 56 }]}>{bones}</Text>
                </View>
              );
            }}
          />
          {game.board.length === 0 && <Text style={[styles.small, { padding: 12 }]}>Nobody’s played yet.</Text>}
        </View>
      )}

      {team && (
        <>
          <View style={styles.table}>
            <View style={styles.thead}>
              <Text style={[styles.th, { width: 34 }]}>#</Text>
              <Text style={[styles.th, { flex: 1 }]}>PACK</Text>
              <Text style={[styles.th, { width: 86, textAlign: 'right' }]}>PER HOUND</Text>
              <Text style={[styles.th, { width: 56, textAlign: 'right' }]}>BONES</Text>
            </View>
            {game.teamBoard.map((t) => (
              <View key={t.team} style={[styles.tr, t.mine && styles.trMe]}>
                <Text style={[styles.td, { width: 34, color: withAlpha(colors.text, 0.6) }]}>{t.rank}</Text>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.dot, { backgroundColor: TEAM_COLOR[t.team as SlotTeam] ?? '#888' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.td}>{teamName(t.team)}</Text>
                    <Text style={styles.small}>
                      {t.members} {t.members === 1 ? 'hound' : 'hounds'} · {fmt(t.total)}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.td, { width: 86, textAlign: 'right' }]}>{fmt(t.avg)}</Text>
                <Text style={[styles.td, styles.bones, { width: 56 }]}>{t.bones > 0 ? fmt(t.bones) : `${p.restMin}+`}</Text>
              </View>
            ))}
          </View>
          {game.mates.length > 0 && (
            <View style={styles.mates}>
              <Text style={styles.matesHead}>Your pack: the {teamName(game.me.team)}</Text>
              {myShare != null && myTeam && (
                <Text style={styles.share}>
                  {game.over ? 'Your share' : 'Your share now'}: <Text style={styles.shareBones}>{fmt(myShare)} Bones</Text>
                  {myTeam.total > 0 ? ` (your ${fmt(game.me.coins)} of the pack’s ${fmt(myTeam.total)} Paw Coins)` : ''}
                </Text>
              )}
              {game.mates.slice(0, 8).map((m, i) => (
                <View key={`${m.name}${i}`} style={{ flexDirection: 'row' }}>
                  <Text style={[styles.mate, m.me && { fontFamily: font.headingSemibold }]} numberOfLines={1}>
                    {m.me ? 'You' : m.name}
                  </Text>
                  <Text style={styles.mateCoins}>{fmt(m.coins)}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {game.feed.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.th}>BIG WINS TODAY</Text>
          {game.feed.slice(0, 3).map((f, i) => {
            const best = f.wins.reduce((a, w) => (w.n > a.n ? w : a), f.wins[0]);
            const tag = f.best >= 250 ? 'JACKPOT' : f.bet > 1 ? `×${f.bet}` : best?.collar ? 'COLLAR' : 'BIG WIN';
            return (
              <View key={`${f.at}${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.tag, f.best >= 250 ? styles.tagGold : best?.collar ? styles.tagBlue : styles.tagOrange]}>{tag}</Text>
                <Text style={styles.feed} numberOfLines={2}>
                  {f.name}: {best ? lowerFirst(winName(best)) : 'a big win'}
                  {f.bet > 1 ? ` at ×${f.bet}` : ''}, {fmt(f.coins)} Paw Coins
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {live && game.me.joined && (ready === 0 || !pinned) && (
        <Pressable onPress={onPlay} style={styles.open} accessibilityRole="button">
          <Text style={styles.openText}>{ready > 0 ? `Play · ${ready} ${ready === 1 ? 'spin' : 'spins'} ready` : 'Open the machine'}</Text>
        </Pressable>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    small: { fontSize: 12, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
    walletBox: { borderRadius: 14, padding: 14, gap: 6, backgroundColor: '#23263a' },
    walletKicker: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.7, color: '#f0c24a' },
    walletHead: { fontFamily: font.headingSemibold, fontSize: 17, color: '#ffffff' },
    walletSub: { fontSize: 12.5, lineHeight: 18, color: '#c9cad3' },
    walletBtn: { marginTop: 6, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f08a24' },
    walletBtnText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#1b1d29' },
    prize: { borderRadius: 14, padding: 12, gap: 8, backgroundColor: withAlpha('#f0c24a', 0.12), borderWidth: 1, borderColor: withAlpha('#f0c24a', 0.35) },
    pool: { fontFamily: font.headingSemibold, fontSize: 19, color: '#c99a1a' },
    prizeSub: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    ladder: { flexDirection: 'row', gap: 6 },
    rung: { flex: 1, borderRadius: 10, paddingVertical: 6, alignItems: 'center', backgroundColor: withAlpha(colors.text, 0.06) },
    rungPlace: { fontFamily: font.headingSemibold, fontSize: 10, letterSpacing: 0.4, color: withAlpha(colors.text, 0.65) },
    rungBones: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    prizeNote: { fontSize: 11.5, lineHeight: 16, color: withAlpha(colors.text, 0.7) },
    table: { borderRadius: 14, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.04) },
    thead: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.15) },
    th: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.6, color: withAlpha(colors.text, 0.6) },
    tr: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7 },
    trMe: { backgroundColor: withAlpha('#f08a24', 0.16) },
    td: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    bones: { textAlign: 'right', color: '#c99a1a' },
    dot: { width: 10, height: 10, borderRadius: 5 },
    mates: { borderRadius: 14, padding: 12, gap: 5, backgroundColor: withAlpha(colors.text, 0.04) },
    matesHead: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    share: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.75), marginBottom: 4 },
    shareBones: { fontFamily: font.headingSemibold, color: '#c99a1a' },
    mate: { flex: 1, fontSize: 12.5, color: colors.text },
    mateCoins: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    tag: { borderRadius: 999, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, fontSize: 10, fontFamily: font.headingSemibold },
    tagGold: { backgroundColor: '#f0c24a', color: '#161826' },
    tagOrange: { backgroundColor: '#f08a24', color: '#161826' },
    tagBlue: { backgroundColor: '#4f7be0', color: '#ffffff' },
    feed: { flex: 1, fontSize: 12.5, color: withAlpha(colors.text, 0.8) },
    open: { borderRadius: 12, padding: 12, gap: 2, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), alignItems: 'center' },
    openText: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.accentActive },
  });
}

// When a finished game's coins and Bones arrive: it's settled 24 hours after
// the end (settle_challenge_score's grace, for late step syncs) by the job
// at 7 past each hour (settle_due_challenges).
export function arrivalText(endsAt: string, now = new Date()): string {
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return 'Within a day of the end';
  const at = new Date(end + 24 * 3600 * 1000);
  if (at.getMinutes() >= 7) at.setHours(at.getHours() + 1);
  at.setMinutes(7, 0, 0);
  if (at.getTime() <= now.getTime()) return 'Any time now';
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - day.getTime()) / 86400000);
  const when = days === 0 ? `today at ${time}` : days === 1 ? `tomorrow at ${time}` : `${at.toLocaleDateString('en-US', { weekday: 'long' })} at ${time}`;
  return `Arrives ${when}`;
}
