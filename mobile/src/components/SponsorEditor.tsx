import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { SponsorLogo } from './SponsorLine';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { canAddPhoto, pickPhoto } from '../dogPhotos/dogPhotos';
import { uploadSponsorLogo, type ChallengeSponsor } from '../challenges/globalChallenges';
import { listSponsors, type Sponsor } from '../sponsors/sponsorApi';
import { DEAL_STATUS_WORD, deleteSponsorDeal, getSponsorValue, saveSponsorDeal, type DealStatus } from '../sponsors/sponsorMoney';
import { SponsorPrizesEditor, giftsProblem, type GiftDraft } from './SponsorPrizesEditor';

// A Global challenge's sponsor, as an admin types it (0111, and 0203's
// placements): the logo, name, link and message, then where they show.
// Golf (the Hound Open) gets the course boards, a hole of their own and a
// message at the finish. Used by Create and by Admin → Sponsors.
// Since 0368 the sponsor is picked from the shared list (Admin → Publish →
// Sponsors), or a new one typed in joins it; the Global keeps only where
// they show and its own extras.

export interface SponsorDraft {
  // The shared sponsor picked (0368); null for one typed in.
  sponsorId: string | null;
  // What they're paying for this Global (0371), dollars as typed; blank for
  // no price. Only admins see it.
  priceText?: string;
  priceStatus?: DealStatus;
  priceDealId?: string | null;
  // The sponsor that price was for, to notice a change of sponsor.
  priceSponsorId?: string | null;
  name: string;
  message: string;
  url: string;
  logoUrl: string;
  color: string;
  presented: boolean;
  boards: boolean;
  holeOn: boolean;
  hole: number;
  holeBones: string;
  finishOn: boolean;
  finishMessage: string;
  finishLabel: string;
  prizes: boolean;
  prizeNote: string;
  // The sponsor's own prizes (0391): gift cards, codes. Saved after the
  // Global (saveDraftGifts); only where the editor has withPrice.
  gifts?: GiftDraft[];
  // The Global had sponsor prizes when the editor opened, so an empty list
  // saves (taking them off).
  giftsHad?: boolean;
}

export const SPONSOR_COLORS = ['#f08a24', '#e5484d', '#3fb37f', '#3e8ed0', '#9184d9', '#1f9e9e'];

export function emptySponsorDraft(): SponsorDraft {
  return {
    sponsorId: null,
    priceText: '',
    priceStatus: 'agreed',
    priceDealId: null,
    name: '',
    message: '',
    url: '',
    logoUrl: '',
    color: SPONSOR_COLORS[0],
    presented: true,
    boards: true,
    holeOn: false,
    hole: 7,
    holeBones: '5',
    finishOn: false,
    finishMessage: '',
    finishLabel: '',
    prizes: false,
    prizeNote: '',
    gifts: [],
  };
}

export function draftFromSponsor(s: ChallengeSponsor | null): SponsorDraft {
  if (!s) return emptySponsorDraft();
  return {
    sponsorId: s.sponsorId ?? null,
    name: s.name,
    message: s.message ?? '',
    url: s.url ?? '',
    logoUrl: s.logoUrl ?? '',
    color: s.color ?? SPONSOR_COLORS[0],
    presented: !!s.presented,
    boards: !!s.boards,
    holeOn: s.hole != null,
    hole: s.hole ?? 7,
    holeBones: String(s.holeBones ?? 5),
    finishOn: !!s.finishMessage,
    finishMessage: s.finishMessage ?? '',
    finishLabel: s.finishLabel ?? '',
    prizes: !!s.prizes,
    prizeNote: s.prizeNote ?? '',
  };
}

// The sponsor to save, or null for none. Golf-only placements are left off
// for other kinds.
export function sponsorFromDraft(d: SponsorDraft, golf: boolean): ChallengeSponsor | null {
  const name = d.name.trim();
  if (!name) return null;
  return {
    sponsorId: d.sponsorId,
    name,
    message: d.message.trim() || null,
    url: d.url.trim() || null,
    logoUrl: d.logoUrl.trim() || null,
    color: d.color || null,
    presented: d.presented,
    boards: golf && d.boards,
    hole: golf && d.holeOn ? d.hole : null,
    holeBones: golf && d.holeOn ? Math.max(0, Math.min(100, Math.round(Number(d.holeBones.replace(/[^0-9]/g, '')) || 0))) : null,
    finishMessage: golf && d.finishOn ? d.finishMessage.trim() || null : null,
    finishLabel: golf && d.finishOn ? d.finishLabel.trim() || null : null,
    prizes: false,
    prizeNote: null,
  };
}

// Anything set beyond the plain line (0111): saved with the v2 call.
export function usesPlacements(s: ChallengeSponsor): boolean {
  return !!(s.sponsorId || s.logoUrl || s.presented || s.boards || s.hole != null || s.finishMessage || s.prizes || (s.color && s.color !== SPONSOR_COLORS[0]));
}

// A sentence to show, or null when it's fine to save.
export function sponsorDraftProblem(d: SponsorDraft): string | null {
  const price = (d.priceText ?? '').replace(/[$,\s]/g, '');
  if (price && (!Number.isFinite(Number(price)) || Number(price) < 0)) return 'Write what they’re paying in dollars, like 500.';
  const gifts = d.name.trim() || d.sponsorId ? giftsProblem(d.gifts) : null;
  if (gifts) return gifts;
  if (d.sponsorId) return null;
  const name = d.name.trim();
  const anything = d.message.trim() || d.url.trim() || d.logoUrl.trim() || d.finishMessage.trim() || d.prizeNote.trim();
  if (!name) return anything ? 'Add the sponsor’s name, or clear the rest.' : null;
  if (d.url.trim() && !/^https:\/\/\S+$/.test(d.url.trim())) return 'The sponsor’s link must start with https://';
  if (d.logoUrl.trim() && !/^https:\/\/\S+$/.test(d.logoUrl.trim())) return 'The logo’s address must start with https://';
  if (d.finishOn && !d.finishMessage.trim()) return 'Write the finish message, or turn it off.';
  return null;
}

// The price on a Global's draft, saved once the Global and its sponsor are
// (0371): a price typed in sets it, a price cleared takes it off. The
// sponsor of a new one typed in is found from the Global.
export async function saveDraftPrice(d: SponsorDraft, challengeId: string, sponsorId: string | null): Promise<void> {
  const price = (d.priceText ?? '').replace(/[$,\s]/g, '');
  if (!price) {
    if (d.priceDealId) await deleteSponsorDeal(d.priceDealId);
    return;
  }
  if (!sponsorId) throw new Error('No sponsor to price.');
  let id = d.priceDealId ?? null;
  // Another sponsor now: the old one's price comes off, this one's goes on.
  if (id && d.priceSponsorId && d.priceSponsorId !== sponsorId) {
    await deleteSponsorDeal(id);
    id = null;
  }
  await saveSponsorDeal({
    id,
    sponsorId,
    challengeId,
    amount: Math.round(Number(price) * 100) / 100,
    status: d.priceStatus ?? 'agreed',
  });
}

// A Global's price as it is now, to fill the draft (0371); nothing before it.
export async function draftPriceFor(sponsorId: string | null | undefined, challengeId: string): Promise<Partial<SponsorDraft>> {
  if (!sponsorId) return {};
  const v = await getSponsorValue(sponsorId).catch(() => null);
  const item = v?.items.find((i) => i.kind === 'global' && i.refId === challengeId);
  if (!item || item.amount == null) return {};
  return { priceText: String(item.amount / 100), priceStatus: item.status ?? 'agreed', priceDealId: item.dealId, priceSponsorId: sponsorId };
}

export function SponsorEditor({
  value,
  onChange,
  golf,
  withPrice = false,
}: {
  value: SponsorDraft;
  onChange: (next: SponsorDraft) => void;
  // Golf (the Hound Open): the course boards, the hole sponsor, the finish.
  golf: boolean;
  // What they're paying for this Global (0371): Create, and the Global's
  // sponsor button on Admin.
  withPrice?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [uploading, setUploading] = useState(false);
  // The shared sponsors (0368); empty before it, or with none yet, and then
  // it's typed in as before.
  const [list, setList] = useState<Sponsor[]>([]);
  const [typing, setTyping] = useState(!value.sponsorId && !!value.name.trim());
  useEffect(() => {
    let live = true;
    listSponsors().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);
  const set = (patch: Partial<SponsorDraft>) => onChange({ ...value, ...patch });
  const picked = value.sponsorId ? list.find((x) => x.id === value.sponsorId) ?? null : null;
  const mode: 'none' | 'pick' | 'new' = list.length === 0 || typing ? 'new' : value.sponsorId ? 'pick' : 'none';
  const pick = (x: Sponsor) => {
    setTyping(false);
    set({ sponsorId: x.id, name: x.name, message: x.message ?? '', url: x.link, logoUrl: x.logo ?? '', color: x.color });
  };
  const blank = { sponsorId: null, name: '', message: '', url: '', logoUrl: '', color: SPONSOR_COLORS[0] };
  const chip = (key: string, label: string, on: boolean, press: () => void, x?: Sponsor) => (
    <Pressable
      key={key}
      onPress={press}
      style={[styles.pickChip, on && styles.pickChipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
    >
      {x && <SponsorLogo sponsor={{ name: x.name, message: null, url: null, logoUrl: x.logo, color: x.color }} size={20} />}
      <Text style={[styles.pickText, on && { color: colors.bg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
  const preview: ChallengeSponsor = {
    name: value.name.trim() || 'Sponsor',
    message: null,
    url: null,
    logoUrl: value.logoUrl.trim() || null,
    color: value.color,
  };

  const pickLogo = async () => {
    try {
      const photo = await pickPhoto('library');
      if (!photo) return;
      setUploading(true);
      const url = await uploadSponsorLogo(photo.base64);
      set({ logoUrl: url });
    } catch (e) {
      Alert.alert('Logo', e instanceof Error ? e.message : 'Couldn’t upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const toggle = (label: string, note: string, on: boolean, flip: (v: boolean) => void) => (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.note}>{note}</Text>
      </View>
      <Switch value={on} onValueChange={flip} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} accessibilityLabel={label} />
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      {list.length > 0 && (
        <View style={styles.pickRow}>
          {chip('none', 'None', mode === 'none', () => {
            setTyping(false);
            set(blank);
          })}
          {list.map((x) => chip(x.id, x.name, mode === 'pick' && value.sponsorId === x.id, () => pick(x), x))}
          {chip('new', '+ New sponsor', mode === 'new', () => {
            setTyping(true);
            set(blank);
          })}
        </View>
      )}
      {mode === 'pick' && (
        <View style={styles.pickedCard}>
          <View style={styles.logoRow}>
            <SponsorLogo sponsor={{ name: value.name, message: null, url: null, logoUrl: value.logoUrl || null, color: value.color }} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.label}>{value.name}</Text>
              {!!value.message && <Text style={styles.note}>{value.message}</Text>}
              {!!value.url && (
                <Text style={styles.note} numberOfLines={1}>
                  {value.url}
                </Text>
              )}
            </View>
          </View>
          <Text style={styles.note}>
            {picked || !list.length
              ? 'Their name, logo, colour, link and message are the sponsor’s: change them in Admin → Publish → Sponsors, and they change everywhere they show.'
              : 'Archived in Admin → Publish → Sponsors: it stays on this one.'}
          </Text>
        </View>
      )}
      {mode === 'new' && (
      <>
      {list.length > 0 && <Text style={styles.note}>A new sponsor joins the sponsors list, ready for other games.</Text>}
      <View style={styles.logoRow}>
        <Pressable
          onPress={canAddPhoto() ? pickLogo : undefined}
          disabled={uploading || !canAddPhoto()}
          style={styles.logoBox}
          accessibilityRole="button"
          accessibilityLabel={value.logoUrl ? 'Change the sponsor’s logo' : 'Add the sponsor’s logo'}
        >
          {uploading ? <ActivityIndicator color={colors.accent} /> : <SponsorLogo sponsor={preview} size={44} />}
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.note}>
            {canAddPhoto() ? 'Tap to pick a square logo, or paste its https address below.' : 'Paste the logo’s https address below.'}
          </Text>
          <View style={styles.swatches}>
            {SPONSOR_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => set({ color: c })}
                style={[styles.swatch, { backgroundColor: c }, value.color === c && styles.swatchOn]}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${c}`}
                accessibilityState={{ selected: value.color === c }}
              />
            ))}
          </View>
        </View>
      </View>
      <TextField label="Sponsor name" value={value.name} onChangeText={(t: string) => set({ name: t })} placeholder="e.g. Acme Running Co." maxLength={40} />
      <TextField
        label="Message"
        value={value.message}
        onChangeText={(t: string) => set({ message: t })}
        placeholder="e.g. Every mile tells a story."
        maxLength={100}
      />
      <TextField
        label="Link"
        value={value.url}
        onChangeText={(t: string) => set({ url: t })}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={200}
      />
      <TextField
        label="Logo address (optional)"
        value={value.logoUrl}
        onChangeText={(t: string) => set({ logoUrl: t })}
        placeholder="https://…/logo.png"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={300}
      />
      </>
      )}

      {mode !== 'none' && withPrice && (
        <View style={styles.priceBox}>
          <Text style={styles.heading}>What they’re paying (optional)</Text>
          <TextField
            label="Price in dollars"
            value={value.priceText ?? ''}
            onChangeText={(t: string) => set({ priceText: t })}
            placeholder="e.g. 500"
            keyboardType="decimal-pad"
            maxLength={12}
          />
          <View style={styles.pickRow}>
            {(['agreed', 'invoiced', 'paid'] as DealStatus[]).map((st) => {
              const on = (value.priceStatus ?? 'agreed') === st;
              return (
                <Pressable
                  key={st}
                  onPress={() => set({ priceStatus: st })}
                  style={[styles.pickChip, on && styles.pickChipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.pickText, on && { color: colors.bg }]}>{DEAL_STATUS_WORD[st]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.note}>
            Only admins see it. It goes on their report and Sponsor finances, against what this Global brings them; dates and notes are on their report.
          </Text>
        </View>
      )}

      {mode !== 'none' && (
      <>
      <Text style={styles.heading}>Where they show</Text>
      {toggle('Presented by', 'On the title, Today and the leaderboard', value.presented, (v) => set({ presented: v }))}
      {golf && toggle('Boards on the course', 'Behind every green', value.boards, (v) => set({ boards: v }))}
      {golf && toggle('Hole sponsor', 'A hole of their own: birdie it and they add Bones', value.holeOn, (v) => set({ holeOn: v }))}
      {golf && value.holeOn && (
        <View style={{ gap: 8 }}>
          <View style={styles.holes}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
              const on = value.hole === n;
              return (
                <Pressable
                  key={n}
                  onPress={() => set({ hole: n })}
                  style={[styles.holeChip, on && styles.holeChipOn]}
                  accessibilityRole="button"
                  accessibilityLabel={`Hole ${n}`}
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.holeText, on && { color: colors.bg }]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label="Bones for a birdie there"
            value={value.holeBones}
            onChangeText={(t: string) => set({ holeBones: t })}
            keyboardType="number-pad"
            maxLength={3}
          />
          <Text style={styles.note}>On 18 holes it’s that hole on both nines.</Text>
        </View>
      )}
      {golf && toggle('Finish message', 'Once, when someone finishes every hole', value.finishOn, (v) => set({ finishOn: v }))}
      {golf && value.finishOn && (
        <View style={{ gap: 8 }}>
          <TextField
            label="Message"
            value={value.finishMessage}
            onChangeText={(t: string) => set({ finishMessage: t })}
            placeholder="e.g. Your feet earned a new pair."
            maxLength={120}
          />
          <TextField
            label="Link label"
            value={value.finishLabel}
            onChangeText={(t: string) => set({ finishLabel: t })}
            placeholder="e.g. See Acme’s trail shoes"
            maxLength={30}
          />
        </View>
      )}
      {/* "Prizes from" is gone (Steve, Dec 2026, picture first: the
          sponsor shows once, as "Presented by"). Their own prizes are
          codes now (0391). */}
      {withPrice && <SponsorPrizesEditor value={value.gifts ?? []} onChange={(g) => set({ gifts: g })} />}
      <Text style={styles.note}>
        Sponsors see counts only (views, taps, prizes used), never who played.
      </Text>
      </>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    logoBox: {
      width: 64,
      height: 64,
      borderRadius: 14,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: withAlpha(colors.text, 0.3),
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatches: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    pickChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      maxWidth: 220,
      paddingHorizontal: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.18),
    },
    pickChipOn: { backgroundColor: colors.text, borderColor: colors.text },
    pickText: { flexShrink: 1, fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    priceBox: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    pickedCard: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    swatch: { width: 30, height: 30, borderRadius: 15 },
    swatchOn: { borderWidth: 3, borderColor: colors.text },
    heading: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.7), marginTop: 4 },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    note: { fontSize: 12, lineHeight: 16, color: withAlpha(colors.text, 0.6) },
    holes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    holeChip: {
      width: 44,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.18),
      alignItems: 'center',
      justifyContent: 'center',
    },
    holeChipOn: { backgroundColor: colors.text, borderColor: colors.text },
    holeText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
  });
}
