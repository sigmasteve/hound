import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { TextField } from './TextField';
import { SPONSOR_COLORS } from './SponsorEditor';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { canAddPhoto, pickPhoto } from '../dogPhotos/dogPhotos';
import { uploadSponsorLogo } from '../challenges/globalChallenges';
import {
  getSponsorCampaigns,
  PLACEMENT_LABEL,
  RANGE_TARGET_YARDS,
  saveSponsorCampaign,
  SURFACE_LABEL,
  SURFACE_PLACEMENTS,
  seenTime,
  setSponsorCampaign,
  type SponsorCampaign,
  type SponsorOverview,
  type SponsorPlacement,
  type SponsorSurface,
} from '../sponsors/sponsorApi';

// Sponsor campaigns (0363; Steve, Dec 2026: Fetch Trail sponsorships,
// "time-limited, set in the admin console, allows for engagement numbers,
// as well as time seen"; mock-up Spons5). In Publish (`editable`): new and
// edit, the logo, dates, placements and rewards, Pause / Resume / End. In
// Overview → Games: each campaign's report. Counts only, test accounts left
// out: nothing about a person goes to the sponsor. One card a surface
// (Fetch Trail, Hound Range: 0365's named target, golden ball, bay screen,
// back wall, prizes and finish).

interface Draft {
  id?: string;
  name: string;
  logo: string;
  color: string;
  link: string;
  label: string;
  message: string;
  sign: string;
  start: string; // YYYY-MM-DD
  days: string;
  placements: SponsorPlacement[];
  continuesDay: string;
  lookTreats: string;
  target: number;
  prizeNote: string;
}

const STATUS_LABEL: Record<string, string> = { live: 'Live', scheduled: 'Scheduled', paused: 'Paused', ended: 'Ended', waiting: 'Waiting (another is live)' };

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function newDraft(surface: SponsorSurface): Draft {
  return {
    name: '',
    logo: '',
    color: SPONSOR_COLORS[5],
    link: 'https://',
    label: 'See the offer',
    message: '',
    sign: '',
    start: ymd(new Date()),
    days: '30',
    placements: [...SURFACE_PLACEMENTS[surface]],
    continuesDay: '1',
    lookTreats: '25',
    target: 200,
    prizeNote: '',
  };
}

function draftOf(c: SponsorCampaign): Draft {
  const s = new Date(c.startsAt);
  const days = Math.max(1, Math.round((new Date(c.endsAt).getTime() - s.getTime()) / 86_400_000));
  return {
    id: c.id,
    name: c.name,
    logo: c.logo ?? '',
    color: c.color,
    link: c.link,
    label: c.label,
    message: c.message ?? '',
    sign: c.sign ?? '',
    start: ymd(s),
    days: String(days),
    placements: c.placements,
    continuesDay: String(c.continuesDay),
    lookTreats: String(c.lookTreats),
    target: c.target ?? 200,
    prizeNote: c.prizeNote ?? '',
  };
}

export function SponsorCampaignsCard({
  editable = false,
  surface = 'fetch_trail',
  onChanged,
}: {
  editable?: boolean;
  surface?: SponsorSurface;
  onChanged?: (o: SponsorOverview) => void;
}) {
  const where = SURFACE_LABEL[surface];
  const range = surface === 'range';
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<SponsorOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(() => {
    getSponsorCampaigns()
      .then((d) => {
        setData(d);
        setError(null);
        onChanged?.(d);
      })
      .catch((e) =>
        setError(e instanceof Error && /admin_sponsor_campaigns/.test(e.message) ? 'Run 0363_sponsor_campaigns.sql to add sponsors.' : e instanceof Error ? e.message : 'Could not load them.'),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(load);

  const pickLogo = async () => {
    if (!draft) return;
    try {
      const photo = await pickPhoto('library');
      if (!photo) return;
      setUploading(true);
      const url = await uploadSponsorLogo(photo.base64);
      setDraft((d) => (d ? { ...d, logo: url } : d));
    } catch (e) {
      Alert.alert('Logo', e instanceof Error ? e.message : 'Couldn’t upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const [y, m, d] = draft.start.split('-').map(Number);
    const days = Number(draft.days);
    const startDay = new Date(y, (m || 1) - 1, d || 1);
    if (!y || Number.isNaN(startDay.getTime())) return Alert.alert('Start', 'Enter the start as YYYY-MM-DD.');
    if (!Number.isInteger(days) || days < 1 || days > 366) return Alert.alert('Days', 'Run it for 1 to 366 days.');
    if (!draft.name.trim()) return Alert.alert('Name', 'Give the sponsor a name.');
    if (!/^https:\/\/\S+\.\S+/.test(draft.link.trim())) return Alert.alert('Link', 'The link starts with https://');
    // Today starts now; a later day at its midnight.
    const startsAt = ymd(startDay) === ymd(new Date()) ? new Date() : startDay;
    const endsAt = new Date(startDay.getTime() + days * 86_400_000);
    setBusy(true);
    try {
      await saveSponsorCampaign({
        id: draft.id,
        surface,
        name: draft.name.trim(),
        logo: draft.logo.trim() || null,
        color: draft.color,
        link: draft.link.trim(),
        label: draft.label.trim() || 'See the offer',
        message: draft.message.trim(),
        sign: draft.sign.trim(),
        startsAt,
        endsAt,
        placements: draft.placements,
        continuesDay: Math.max(0, Math.min(5, Number(draft.continuesDay) || 0)),
        lookTreats: Math.max(0, Math.min(500, Number(draft.lookTreats) || 0)),
        target: range ? draft.target : null,
        prizeNote: range ? draft.prizeNote.trim() : '',
      });
      setDraft(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const act = async (c: SponsorCampaign, action: 'pause' | 'resume' | 'end') => {
    const go = async () => {
      setBusy(true);
      try {
        await setSponsorCampaign(c.id, action);
        load();
      } catch (e) {
        Alert.alert('Couldn’t change it', e instanceof Error ? e.message : 'Try again.');
      } finally {
        setBusy(false);
      }
    };
    if (action === 'end') Alert.alert(`End ${c.name}?`, `It comes off ${where} now and can’t be turned back on. Its report stays.`, [{ text: 'Keep it' }, { text: 'End now', style: 'destructive', onPress: go }]);
    else void go();
  };

  const mine = (data?.campaigns ?? []).filter((c) => (c.surface ?? 'fetch_trail') === surface);
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>{where} sponsors</Text>
      <Text style={styles.note}>
        {editable
          ? range
            ? 'A sponsor on Hound Range for a while: a named target that scores double, the golden ball in their colour, the bay screen and the back wall, prizes from them, and their link after your last ball. One is live at a time (the latest to start), in every Hound Range game.'
            : 'A sponsor on Fetch Trail for a while: where it shows and what a visit earns. One is live at a time (the latest to start).'
          : 'Each campaign: people reached, times seen, time on screen, link taps and what visits earned. The campaigns are in Publish.'}
      </Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={{ gap: 10 }}>
          {mine.length === 0 && !draft ? <Text style={styles.note}>No sponsors yet.</Text> : null}
          {mine.map((c) => {
            const ctr = c.report.views > 0 ? `${((c.report.taps / c.report.views) * 100).toFixed(1)}%` : '—';
            return (
              <View key={c.id} style={[styles.campaign, { borderColor: withAlpha(c.color, 0.5) }]}>
                <View style={styles.headRow}>
                  {c.logo ? <Image source={{ uri: c.logo }} style={styles.logo} /> : <View style={[styles.logo, { backgroundColor: c.color }]} />}
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={styles.small}>
                      {STATUS_LABEL[c.status] ?? c.status} · {new Date(c.startsAt).toLocaleDateString()} – {new Date(c.endsAt).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
                <Text style={styles.value}>
                  {c.report.people.toLocaleString()} people · seen {c.report.views.toLocaleString()} times · {seenTime(c.report.seconds)} on screen · {c.report.taps} taps ({ctr})
                </Text>
                {range ? (
                  <Text style={styles.small}>
                    Target hits{c.target ? ` (the ${c.target})` : ''}: {c.report.targetHits.toLocaleString()} · golden balls: {c.report.goldenBalls.toLocaleString()}
                    {c.prizeNote ? ` · prize note: “${c.prizeNote}”` : ''}
                  </Text>
                ) : (
                  <Text style={styles.small}>
                    Visit & keep going: {c.report.continues} · treats for a look: {c.report.treats.toLocaleString()} to {c.report.lookers} people
                  </Text>
                )}
                {c.placements.map((p) => {
                  const r = c.report.byPlacement[p];
                  const max = Math.max(1, ...Object.values(c.report.byPlacement).map((x) => x?.views ?? 0));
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
                {editable && c.status !== 'ended' ? (
                  <View style={styles.btnRow}>
                    <Button label="Edit" small variant="secondary" disabled={busy} onPress={() => setDraft(draftOf(c))} />
                    <Button label={c.paused ? 'Resume' : 'Pause'} small variant="secondary" disabled={busy} onPress={() => act(c, c.paused ? 'resume' : 'pause')} />
                    <Button label="End now" small variant="ghost" disabled={busy} onPress={() => act(c, 'end')} />
                  </View>
                ) : null}
              </View>
            );
          })}
          {editable && !draft ? <Button label="New sponsor" variant="primary" onPress={() => setDraft(newDraft(surface))} /> : null}
          {editable && draft ? (
            <View style={[styles.campaign, { borderColor: withAlpha(draft.color, 0.6), gap: 10 }]}>
              <Text style={styles.name}>{draft.id ? 'Edit sponsor' : 'New sponsor'}</Text>
              <View style={styles.headRow}>
                <Pressable onPress={canAddPhoto() ? pickLogo : undefined} disabled={uploading || !canAddPhoto()} style={styles.logoBox} accessibilityRole="button" accessibilityLabel="The sponsor’s logo">
                  {uploading ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : draft.logo ? (
                    <Image source={{ uri: draft.logo }} style={styles.logoBig} />
                  ) : (
                    <Text style={styles.small}>Logo</Text>
                  )}
                </Pressable>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.small}>{canAddPhoto() ? 'Tap to pick a square logo, or paste its https address.' : 'Paste the logo’s https address.'}</Text>
                  <View style={styles.swatches}>
                    {SPONSOR_COLORS.map((col) => (
                      <Pressable
                        key={col}
                        onPress={() => set({ color: col })}
                        style={[styles.swatch, { backgroundColor: col }, draft.color === col && { borderColor: colors.text }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Colour ${col}`}
                      />
                    ))}
                  </View>
                </View>
              </View>
              <TextField label="Sponsor name" value={draft.name} onChangeText={(t: string) => set({ name: t })} maxLength={40} />
              <TextField label="Logo address (https)" value={draft.logo} onChangeText={(t: string) => set({ logo: t })} autoCapitalize="none" />
              <TextField label="Link (https)" value={draft.link} onChangeText={(t: string) => set({ link: t })} autoCapitalize="none" keyboardType="url" />
              <TextField label="Button label" value={draft.label} onChangeText={(t: string) => set({ label: t })} maxLength={30} />
              <TextField label={range ? 'Message (after your last ball)' : 'Message (after the run)'} value={draft.message} onChangeText={(t: string) => set({ message: t })} maxLength={120} />
              <TextField
                label={range ? 'Name on the target and the back wall (in lights)' : 'Sign on the trail (letters and numbers, in lights)'}
                value={draft.sign}
                onChangeText={(t: string) => set({ sign: t.toUpperCase() })}
                maxLength={24}
                autoCapitalize="characters"
              />
              <View style={styles.btnRow}>
                <View style={{ flex: 1 }}>
                  <TextField label="Starts (YYYY-MM-DD)" value={draft.start} onChangeText={(t: string) => set({ start: t })} />
                </View>
                <View style={{ width: 110 }}>
                  <TextField label="Days" value={draft.days} onChangeText={(t: string) => set({ days: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
                </View>
              </View>
              <Text style={styles.label}>Where it shows</Text>
              {SURFACE_PLACEMENTS[surface].map((p) => (
                <View key={p} style={styles.switchRow}>
                  <Text style={[styles.small, { flex: 1 }]}>{PLACEMENT_LABEL[p]}</Text>
                  <Switch
                    value={draft.placements.includes(p)}
                    onValueChange={(on) => set({ placements: on ? [...draft.placements, p] : draft.placements.filter((x) => x !== p) })}
                    trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                    ios_backgroundColor={withAlpha(colors.text, 0.3)}
                    accessibilityLabel={PLACEMENT_LABEL[p]}
                  />
                </View>
              ))}
              {range ? (
                <>
                  <Text style={styles.label}>The named target</Text>
                  <View style={styles.btnRow}>
                    {RANGE_TARGET_YARDS.map((y) => (
                      <Pressable
                        key={y}
                        onPress={() => set({ target: y })}
                        style={[styles.yd, draft.target === y && { backgroundColor: draft.color, borderColor: draft.color }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: draft.target === y }}
                        accessibilityLabel={`${y} yards`}
                      >
                        <Text style={[styles.small, draft.target === y && { color: '#fff' }]}>{y}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextField label="Prize note (on the board)" value={draft.prizeNote} onChangeText={(t: string) => set({ prizeNote: t })} maxLength={80} />
                </>
              ) : (
              <View style={styles.btnRow}>
                <View style={{ flex: 1 }}>
                  <TextField label="Free continues a day (0-5)" value={draft.continuesDay} onChangeText={(t: string) => set({ continuesDay: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField label="Treats for a look (0-500)" value={draft.lookTreats} onChangeText={(t: string) => set({ lookTreats: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
                </View>
              </View>
              )}
              <View style={styles.btnRow}>
                <Button label={busy ? 'Saving…' : 'Save'} variant="primary" disabled={busy || uploading} onPress={() => void save()} />
                <Button label="Cancel" variant="ghost" disabled={busy} onPress={() => setDraft(null)} />
              </View>
            </View>
          ) : null}
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    campaign: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    logo: { width: 34, height: 34, borderRadius: 8 },
    logoBox: { width: 60, height: 60, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.2), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    logoBig: { width: 60, height: 60 },
    name: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    label: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
    value: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    bar: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: 6, borderRadius: 3 },
    btnRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    swatches: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    yd: { minWidth: 44, minHeight: 36, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25), alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: 'transparent' },
  });
}
