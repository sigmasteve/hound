import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { TextField } from './TextField';
import { SPONSOR_COLORS } from './SponsorEditor';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { canAddPhoto, pickPhoto } from '../dogPhotos/dogPhotos';
import { uploadSponsorLogo } from '../challenges/globalChallenges';
import { DEAL_STATUS_WORD, deleteSponsorDeal, getSponsorValue, saveSponsorDeal, type DealStatus } from '../sponsors/sponsorMoney';
import {
  getSponsorCampaigns,
  getSponsorGlobals,
  PLACEMENT_LABEL,
  RANGE_TARGET_YARDS,
  saveSponsor,
  saveSponsorCampaign,
  seenTime,
  setSponsorArchived,
  setSponsorCampaign,
  SURFACE_LABEL,
  SURFACE_PLACEMENTS,
  type Sponsor,
  type SponsorCampaign,
  type SponsorGlobal,
  type SponsorOverview,
  type SponsorPlacement,
  type SponsorSurface,
} from '../sponsors/sponsorApi';

// Sponsors (0367; Steve, Dec 2026: "a single shared Sponsor's card. Then for
// each type of challenge, we can select the sponsor and add the additional,
// challenge-specific entries"). A sponsor is entered once (name, logo,
// colour, link and label, message, sign); each game it's on is a campaign
// with only the game's own settings: dates, where it shows, and the game's
// extras (Fetch Trail's free continues and treats, Hound Range's named
// target and prize note). In Publish (`editable`) it's all editable; in
// Overview → Games it's the report, by sponsor. Counts only, test accounts
// left out: nothing about a person goes to the sponsor.

const SURFACES: SponsorSurface[] = ['fetch_trail', 'range', 'threept', 'dunk', 'football'];
const STATUS_LABEL: Record<string, string> = { live: 'Live', scheduled: 'Scheduled', paused: 'Paused', ended: 'Ended', waiting: 'Waiting (another is live)' };

interface SponsorDraft {
  id?: string;
  name: string;
  logo: string;
  color: string;
  link: string;
  label: string;
  message: string;
  sign: string;
}

interface CampaignDraft {
  id?: string;
  sponsorId: string;
  surface: SponsorSurface;
  start: string; // YYYY-MM-DD
  days: string;
  placements: SponsorPlacement[];
  continuesDay: string;
  lookTreats: string;
  target: number;
  prizeNote: string;
  // What they're paying for it (0371): dollars as typed, blank for none.
  priceText?: string;
  priceStatus?: DealStatus;
  priceDealId?: string | null;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const host = (url: string) => url.replace(/^https:\/\//, '').replace(/\/.*$/, '');
const dates = (c: SponsorCampaign) => `${new Date(c.startsAt).toLocaleDateString()} – ${new Date(c.endsAt).toLocaleDateString()}`;

function newSponsor(): SponsorDraft {
  return { name: '', logo: '', color: SPONSOR_COLORS[5], link: 'https://', label: 'See the offer', message: '', sign: '' };
}
function sponsorDraftOf(s: Sponsor): SponsorDraft {
  return { id: s.id, name: s.name, logo: s.logo ?? '', color: s.color, link: s.link || 'https://', label: s.label, message: s.message ?? '', sign: s.sign ?? '' };
}
function newCampaign(sponsorId: string, surface: SponsorSurface): CampaignDraft {
  return {
    sponsorId,
    surface,
    start: ymd(new Date()),
    days: '30',
    placements: [...SURFACE_PLACEMENTS[surface]],
    continuesDay: '1',
    lookTreats: '25',
    target: 200,
    prizeNote: '',
  };
}
function campaignDraftOf(c: SponsorCampaign): CampaignDraft {
  const s = new Date(c.startsAt);
  return {
    id: c.id,
    sponsorId: c.sponsorId ?? '',
    surface: c.surface,
    start: ymd(s),
    days: String(Math.max(1, Math.round((new Date(c.endsAt).getTime() - s.getTime()) / 86_400_000))),
    placements: c.placements,
    continuesDay: String(c.continuesDay),
    lookTreats: String(c.lookTreats),
    target: c.target ?? 200,
    prizeNote: c.prizeNote ?? '',
  };
}

export function SponsorsCard({ editable = false, onChanged }: { editable?: boolean; onChanged?: (o: SponsorOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<SponsorOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sponsorDraft, setSponsorDraft] = useState<SponsorDraft | null>(null);
  const [campaignDraft, setCampaignDraft] = useState<CampaignDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  // The Globals each sponsor is on (0368; empty before it).
  const [globals, setGlobals] = useState<SponsorGlobal[]>([]);

  const load = useCallback(() => {
    getSponsorGlobals().then(setGlobals);
    getSponsorCampaigns()
      .then((d) => {
        setData(d);
        setError(null);
        onChanged?.(d);
      })
      .catch((e) =>
        setError(
          e instanceof Error && /admin_sponsor_campaigns|sponsors/.test(e.message)
            ? 'Run 0367_shared_sponsors.sql to use shared sponsors.'
            : e instanceof Error
              ? e.message
              : 'Could not load them.',
        ),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(load);

  const run = async (f: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await f();
      after?.();
      load();
    } catch (e) {
      Alert.alert('Couldn’t save it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const pickLogo = async () => {
    if (!sponsorDraft) return;
    try {
      const photo = await pickPhoto('library');
      if (!photo) return;
      setUploading(true);
      const url = await uploadSponsorLogo(photo.base64);
      setSponsorDraft((d) => (d ? { ...d, logo: url } : d));
    } catch (e) {
      Alert.alert('Logo', e instanceof Error ? e.message : 'Couldn’t upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const saveSponsorDraft = () => {
    const d = sponsorDraft;
    if (!d) return;
    if (!d.name.trim()) return Alert.alert('Name', 'Give the sponsor a name.');
    if (!/^https:\/\/\S+\.\S+/.test(d.link.trim())) return Alert.alert('Link', 'The link starts with https://');
    void run(
      () =>
        saveSponsor({
          id: d.id,
          name: d.name.trim(),
          logo: d.logo.trim() || null,
          color: d.color,
          link: d.link.trim(),
          label: d.label.trim() || 'See the offer',
          message: d.message.trim(),
          sign: d.sign.trim(),
        }),
      () => setSponsorDraft(null),
    );
  };

  const saveCampaignDraft = () => {
    const d = campaignDraft;
    if (!d) return;
    const [y, m, dd] = d.start.split('-').map(Number);
    const days = Number(d.days);
    const startDay = new Date(y, (m || 1) - 1, dd || 1);
    if (!y || Number.isNaN(startDay.getTime())) return Alert.alert('Start', 'Enter the start as YYYY-MM-DD.');
    if (!Number.isInteger(days) || days < 1 || days > 366) return Alert.alert('Days', 'Run it for 1 to 366 days.');
    // Today starts now; a later day at its midnight.
    const startsAt = ymd(startDay) === ymd(new Date()) ? new Date() : startDay;
    const endsAt = new Date(startDay.getTime() + days * 86_400_000);
    const price = (d.priceText ?? '').replace(/[$,\s]/g, '');
    if (price && (!Number.isFinite(Number(price)) || Number(price) < 0)) return Alert.alert('Price', 'Write what they’re paying in dollars, like 500.');
    void run(async () => {
      const id = await saveSponsorCampaign({
          id: d.id,
          sponsorId: d.sponsorId,
          surface: d.surface,
          startsAt,
          endsAt,
          placements: d.placements,
          continuesDay: Math.max(0, Math.min(5, Number(d.continuesDay) || 0)),
          lookTreats: Math.max(0, Math.min(500, Number(d.lookTreats) || 0)),
          target: d.surface === 'range' ? d.target : null,
          prizeNote: d.surface === 'range' ? d.prizeNote.trim() : '',
        });
      // Its price (0371): set or changed, or off when cleared.
      try {
        if (price) {
          await saveSponsorDeal({ id: d.priceDealId ?? null, sponsorId: d.sponsorId, campaignId: id, amount: Math.round(Number(price) * 100) / 100, status: d.priceStatus ?? 'agreed' });
        } else if (d.priceDealId) {
          await deleteSponsorDeal(d.priceDealId);
        }
      } catch (e) {
        Alert.alert('Saved, but the price didn’t', e instanceof Error ? e.message : 'Set it on their report.');
      }
    }, () => setCampaignDraft(null));
  };

  // Edit a campaign, its price filled in once it's read.
  const editCampaign = (c: SponsorCampaign) => {
    setCampaignDraft(campaignDraftOf(c));
    if (!c.sponsorId) return;
    getSponsorValue(c.sponsorId)
      .then((v) => {
        const item = v?.items.find((i) => i.kind === 'game' && i.refId === c.id);
        if (!item || item.amount == null) return;
        setCampaignDraft((x) =>
          x && x.id === c.id ? { ...x, priceText: String(item.amount! / 100), priceStatus: item.status ?? 'agreed', priceDealId: item.dealId } : x,
        );
      })
      .catch(() => {});
  };

  const act = (c: SponsorCampaign, action: 'pause' | 'resume' | 'end') => {
    const go = () => void run(() => setSponsorCampaign(c.id, action));
    if (action === 'end')
      Alert.alert(`End ${c.name} on ${SURFACE_LABEL[c.surface]}?`, 'It comes off now and can’t be turned back on. Its report stays.', [
        { text: 'Keep it' },
        { text: 'End now', style: 'destructive', onPress: go },
      ]);
    else go();
  };

  const setS = (patch: Partial<SponsorDraft>) => setSponsorDraft((d) => (d ? { ...d, ...patch } : d));
  const setC = (patch: Partial<CampaignDraft>) => setCampaignDraft((d) => (d ? { ...d, ...patch } : d));

  // Each sponsor with its campaigns; campaigns from before 0367 without one
  // go under their own name.
  const groups = useMemo(() => {
    if (!data) return [];
    const bySponsor = new Map<string, SponsorCampaign[]>();
    for (const c of data.campaigns) {
      const k = c.sponsorId ?? `name:${c.name}`;
      bySponsor.set(k, [...(bySponsor.get(k) ?? []), c]);
    }
    const out = data.sponsors.map((s) => ({ sponsor: s, campaigns: bySponsor.get(s.id) ?? [] }));
    for (const [k, cs] of bySponsor) {
      if (k.startsWith('name:')) {
        const c = cs[0];
        out.push({ sponsor: { id: k, name: c.name, logo: c.logo, color: c.color, link: c.link, label: c.label, message: c.message, sign: c.sign, archived: false }, campaigns: cs });
      }
    }
    const withGlobals = out.map((g) => ({ ...g, globals: globals.filter((x) => x.sponsorId === g.sponsor.id) }));
    return editable ? withGlobals : withGlobals.filter((g) => g.campaigns.length > 0 || g.globals.length > 0);
  }, [data, editable, globals]);

  const sponsorEditor = sponsorDraft && (
    <View style={[styles.box, { borderColor: withAlpha(sponsorDraft.color, 0.6), gap: 10 }]}>
      <Text style={styles.name}>{sponsorDraft.id ? 'Edit sponsor' : 'New sponsor'}</Text>
      <Text style={styles.small}>Changes here show on every game this sponsor is on.</Text>
      <View style={styles.headRow}>
        <Pressable onPress={canAddPhoto() ? pickLogo : undefined} disabled={uploading || !canAddPhoto()} style={styles.logoBox} accessibilityRole="button" accessibilityLabel="The sponsor’s logo">
          {uploading ? <ActivityIndicator color={colors.accent} /> : sponsorDraft.logo ? <Image source={{ uri: sponsorDraft.logo }} style={styles.logoBig} /> : <Text style={styles.small}>Logo</Text>}
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.small}>{canAddPhoto() ? 'Tap to pick a square logo, or paste its https address.' : 'Paste the logo’s https address.'}</Text>
          <View style={styles.swatches}>
            {SPONSOR_COLORS.map((col) => (
              <Pressable
                key={col}
                onPress={() => setS({ color: col })}
                style={[styles.swatch, { backgroundColor: col }, sponsorDraft.color === col && { borderColor: colors.text }]}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${col}`}
              />
            ))}
          </View>
        </View>
      </View>
      <TextField label="Sponsor name" value={sponsorDraft.name} onChangeText={(t: string) => setS({ name: t })} maxLength={40} />
      <TextField label="Logo address (https)" value={sponsorDraft.logo} onChangeText={(t: string) => setS({ logo: t })} autoCapitalize="none" />
      <TextField label="Link (https)" value={sponsorDraft.link} onChangeText={(t: string) => setS({ link: t })} autoCapitalize="none" keyboardType="url" />
      <TextField label="Button label" value={sponsorDraft.label} onChangeText={(t: string) => setS({ label: t })} maxLength={30} />
      <TextField label="Message (after a run or the last ball)" value={sponsorDraft.message} onChangeText={(t: string) => setS({ message: t })} maxLength={120} />
      <TextField
        label="Name in lights (signs, targets, the back wall)"
        value={sponsorDraft.sign}
        onChangeText={(t: string) => setS({ sign: t.toUpperCase() })}
        maxLength={24}
        autoCapitalize="characters"
      />
      <View style={styles.btnRow}>
        <Button label={busy ? 'Saving…' : 'Save sponsor'} variant="primary" disabled={busy || uploading} onPress={saveSponsorDraft} />
        <Button label="Cancel" variant="ghost" disabled={busy} onPress={() => setSponsorDraft(null)} />
      </View>
    </View>
  );

  const campaignEditor = (s: Sponsor) =>
    campaignDraft &&
    campaignDraft.sponsorId === s.id && (
      <View style={[styles.box, { borderColor: withAlpha(s.color, 0.6), gap: 10 }]}>
        <Text style={styles.name}>
          {s.name} on {SURFACE_LABEL[campaignDraft.surface]}
        </Text>
        <View style={styles.btnRow}>
          <View style={{ flex: 1 }}>
            <TextField label="Starts (YYYY-MM-DD)" value={campaignDraft.start} onChangeText={(t: string) => setC({ start: t })} />
          </View>
          <View style={{ width: 110 }}>
            <TextField label="Days" value={campaignDraft.days} onChangeText={(t: string) => setC({ days: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
          </View>
        </View>
        <Text style={styles.label}>Where it shows</Text>
        {SURFACE_PLACEMENTS[campaignDraft.surface].map((p) => (
          <View key={p} style={styles.switchRow}>
            <Text style={[styles.small, { flex: 1 }]}>{PLACEMENT_LABEL[p]}</Text>
            <Switch
              value={campaignDraft.placements.includes(p)}
              onValueChange={(on) => setC({ placements: on ? [...campaignDraft.placements, p] : campaignDraft.placements.filter((x) => x !== p) })}
              trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
              accessibilityLabel={PLACEMENT_LABEL[p]}
            />
          </View>
        ))}
        {campaignDraft.surface === 'range' ? (
          <>
            <Text style={styles.label}>The named target</Text>
            <View style={styles.btnRow}>
              {RANGE_TARGET_YARDS.map((y) => (
                <Pressable
                  key={y}
                  onPress={() => setC({ target: y })}
                  style={[styles.yd, campaignDraft.target === y && { backgroundColor: s.color, borderColor: s.color }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: campaignDraft.target === y }}
                  accessibilityLabel={`${y} yards`}
                >
                  <Text style={[styles.small, campaignDraft.target === y && { color: '#fff' }]}>{y}</Text>
                </Pressable>
              ))}
            </View>
            <TextField label="Prize note (on the board)" value={campaignDraft.prizeNote} onChangeText={(t: string) => setC({ prizeNote: t })} maxLength={80} />
          </>
        ) : (
          <View style={styles.btnRow}>
            <View style={{ flex: 1 }}>
              <TextField label="Free continues a day (0-5)" value={campaignDraft.continuesDay} onChangeText={(t: string) => setC({ continuesDay: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label="Treats for a look (0-500)" value={campaignDraft.lookTreats} onChangeText={(t: string) => setC({ lookTreats: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
            </View>
          </View>
        )}
        <View style={styles.priceBox}>
          <Text style={styles.label}>What they’re paying (optional)</Text>
          <TextField
            label="Price in dollars"
            value={campaignDraft.priceText ?? ''}
            onChangeText={(t: string) => setC({ priceText: t })}
            placeholder="e.g. 500"
            keyboardType="decimal-pad"
            maxLength={12}
          />
          <View style={styles.btnRow}>
            {(['agreed', 'invoiced', 'paid'] as DealStatus[]).map((st) => {
              const on = (campaignDraft.priceStatus ?? 'agreed') === st;
              return (
                <Pressable
                  key={st}
                  onPress={() => setC({ priceStatus: st })}
                  style={[styles.statusChip, on && { backgroundColor: colors.text, borderColor: colors.text }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.small, on && { color: colors.bg }]}>{DEAL_STATUS_WORD[st]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.small}>Only admins see it. It goes on their report and Sponsor finances; dates and notes are on their report.</Text>
        </View>
        <View style={styles.btnRow}>
          <Button label={busy ? 'Saving…' : 'Save'} variant="primary" disabled={busy} onPress={saveCampaignDraft} />
          <Button label="Cancel" variant="ghost" disabled={busy} onPress={() => setCampaignDraft(null)} />
        </View>
      </View>
    );

  const report = (c: SponsorCampaign) => {
    const ctr = c.report.views > 0 ? `${((c.report.taps / c.report.views) * 100).toFixed(1)}%` : '—';
    const max = Math.max(1, ...Object.values(c.report.byPlacement).map((x) => x?.views ?? 0));
    return (
      <View style={{ gap: 6 }}>
        <Text style={styles.value}>
          {c.report.people.toLocaleString()} people · seen {c.report.views.toLocaleString()} times · {seenTime(c.report.seconds)} on screen · {c.report.taps} taps ({ctr})
        </Text>
        <Text style={styles.small}>
          {c.surface === 'range'
            ? `Target hits${c.target ? ` (the ${c.target})` : ''}: ${c.report.targetHits.toLocaleString()} · golden balls: ${c.report.goldenBalls.toLocaleString()} · bonus balls for a visit: ${c.report.bonusBalls.toLocaleString()} to ${c.report.visitors} people${c.prizeNote ? ` · prize note: “${c.prizeNote}”` : ''}`
            : `Visit & keep going: ${c.report.continues} · treats for a look: ${c.report.treats.toLocaleString()} to ${c.report.lookers} people`}
        </Text>
        {c.placements.map((p) => {
          const r = c.report.byPlacement[p];
          return (
            <View key={p} style={{ gap: 2 }}>
              <Text style={styles.small}>
                {PLACEMENT_LABEL[p]}: {(r?.views ?? 0).toLocaleString()} seen{r?.seconds ? ` · ${seenTime(r.seconds)}` : ''}
                {r?.taps ? ` · ${r.taps} taps` : ''}
              </Text>
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${((r?.views ?? 0) / max) * 100}%`, backgroundColor: c.color }]} />
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Sponsors</Text>
      <Text style={styles.note}>
        {editable
          ? 'Enter a sponsor once: its name, logo, colour and link. Then put it on a game, each with its own dates, where it shows and the game’s extras. One is live on a game at a time (the latest to start). A Global picks its sponsor from this list too, when it’s published or from its sponsor button.'
          : 'Each sponsor, and how it did on each game: people reached, times seen, time on screen and taps. Sponsors are set up in Publish.'}
      </Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={{ gap: 12 }}>
          {groups.length === 0 && !sponsorDraft ? <Text style={styles.note}>No sponsors yet.</Text> : null}
          {groups.map(({ sponsor: s, campaigns, globals: onGlobals }) => {
            const realSponsor = !s.id.startsWith('name:');
            const editingThis = sponsorDraft?.id === s.id;
            const onNow = new Set(campaigns.filter((c) => c.status !== 'ended').map((c) => c.surface));
            return (
              <View key={s.id} style={[styles.box, { borderColor: withAlpha(s.color, 0.5) }, s.archived && { opacity: 0.6 }]}>
                <View style={styles.headRow}>
                  {s.logo ? <Image source={{ uri: s.logo }} style={styles.logo} /> : <View style={[styles.logo, { backgroundColor: s.color }]} />}
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {s.name}
                      {s.archived ? ' (archived)' : ''}
                    </Text>
                    <Text style={styles.small} numberOfLines={1}>
                      {s.link ? `${host(s.link)} · “${s.label}”` : 'No link yet'}
                    </Text>
                  </View>
                  {realSponsor && !editingThis ? (
                    <Button label="Report" small variant="secondary" onPress={() => navigation.navigate('SponsorReport', { sponsorId: s.id })} />
                  ) : null}
                  {editable && realSponsor && !editingThis ? (
                    <Button label="Edit" small variant="secondary" disabled={busy} onPress={() => setSponsorDraft(sponsorDraftOf(s))} />
                  ) : null}
                </View>
                {editingThis ? sponsorEditor : null}
                {campaigns.map((c) => (
                  <View key={c.id} style={styles.campaign}>
                    <View style={styles.headRow}>
                      <Text style={[styles.label, { flex: 1 }]}>
                        {SURFACE_LABEL[c.surface]} · {STATUS_LABEL[c.status] ?? c.status}
                      </Text>
                      <Text style={styles.small}>{dates(c)}</Text>
                    </View>
                    {!editable || campaignDraft?.id !== c.id ? report(c) : null}
                    {editable && realSponsor && c.status !== 'ended' && campaignDraft?.id !== c.id ? (
                      <View style={styles.btnRow}>
                        <Button label="Edit" small variant="secondary" disabled={busy} onPress={() => editCampaign(c)} />
                        <Button label={c.paused ? 'Resume' : 'Pause'} small variant="secondary" disabled={busy} onPress={() => act(c, c.paused ? 'resume' : 'pause')} />
                        <Button label="End now" small variant="ghost" disabled={busy} onPress={() => act(c, 'end')} />
                      </View>
                    ) : null}
                    {campaignDraft?.id === c.id ? campaignEditor(s) : null}
                  </View>
                ))}
                {onGlobals.map((g) => (
                  <View key={g.id} style={styles.campaign}>
                    <View style={styles.headRow}>
                      <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>
                        Global · {g.name} · {STATUS_LABEL[g.status] ?? g.status}
                      </Text>
                      <Text style={styles.small}>
                        {new Date(g.startsAt).toLocaleDateString()} – {new Date(g.endsAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text style={styles.small}>
                      Seen {g.views.toLocaleString()} times · {g.taps.toLocaleString()} taps · where they show: the Global’s sponsor button; the full report: Report above
                    </Text>
                  </View>
                ))}
                {editable && realSponsor && campaignDraft && !campaignDraft.id && campaignDraft.sponsorId === s.id ? campaignEditor(s) : null}
                {editable && realSponsor && !s.archived && !campaignDraft && !s.link ? (
                  <Text style={styles.small}>Add their link (Edit) to put them on Fetch Trail or Hound Range.</Text>
                ) : null}
                {editable && realSponsor && !s.archived && !campaignDraft && !!s.link ? (
                  <View style={styles.btnRow}>
                    <Text style={styles.small}>Put on:</Text>
                    {SURFACES.filter((g) => !onNow.has(g)).map((g) => (
                      <Button key={g} label={`+ ${SURFACE_LABEL[g]}`} small variant="secondary" disabled={busy} onPress={() => setCampaignDraft(newCampaign(s.id, g))} />
                    ))}
                    {onNow.size === SURFACES.length ? <Text style={styles.small}>every game</Text> : null}
                  </View>
                ) : null}
                {editable && realSponsor && onNow.size === 0 && !onGlobals.some((g) => g.status !== 'ended') && !editingThis ? (
                  <Pressable onPress={() => void run(() => setSponsorArchived(s.id, !s.archived))} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center' }}>
                    <Text style={styles.link}>{s.archived ? 'Bring back' : 'Archive this sponsor'}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {editable && sponsorDraft && !sponsorDraft.id ? sponsorEditor : null}
          {editable && !sponsorDraft ? <Button label="New sponsor" variant="primary" onPress={() => setSponsorDraft(newSponsor())} /> : null}
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
    campaign: { gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: withAlpha(colors.text, 0.1) },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    logo: { width: 34, height: 34, borderRadius: 8 },
    logoBox: { width: 60, height: 60, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.2), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    logoBig: { width: 60, height: 60 },
    name: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    label: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
    value: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    bar: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: 6, borderRadius: 3 },
    btnRow: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    priceBox: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    statusChip: { minHeight: 36, minWidth: 80, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    swatches: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: 'transparent' },
    yd: { minWidth: 44, minHeight: 36, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25), alignItems: 'center', justifyContent: 'center' },
  });
}
