import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlusIcon, TrashIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getAdminSponsorPrizes, prizeWho, saveAdminSponsorPrizes, type AdminPrize, type AdminPrizeWinner, type PrizeKind } from '../sponsors/sponsorPrizes';

// A Global's prizes from its sponsor, as Admin types them (0391): who it's
// for, what it is, and the codes: one each (a gift card a winner) or one
// for everyone (15% off). Part of SponsorEditor (Create, and the Global's
// sponsor button on Admin); saved once the Global is.

export interface GiftDraft {
  id: number | null;
  everyone: boolean;
  from: number;
  to: number;
  title: string;
  detail: string;
  link: string;
  shared: boolean;
  sharedCode: string;
  codesText: string;
  // 0532: a goal prize ("Reach 20"), what kind it is, its value in
  // dollars, the last day to use it, and the countries it's for.
  goal: string;
  kind: PrizeKind;
  value: string;
  expires: string;
  countries: string;
  // Read only: who has it already (Admin, after the Global pays).
  winners?: AdminPrizeWinner[];
}

const WHO: { key: string; label: string; everyone: boolean; from: number; to: number }[] = [
  { key: '1', label: '1st', everyone: false, from: 1, to: 1 },
  { key: '2', label: '2nd', everyone: false, from: 2, to: 2 },
  { key: '3', label: '3rd', everyone: false, from: 3, to: 3 },
  { key: 't3', label: 'Top 3', everyone: false, from: 1, to: 3 },
  { key: '410', label: '4th–10th', everyone: false, from: 4, to: 10 },
  { key: 't10', label: 'Top 10', everyone: false, from: 1, to: 10 },
  { key: 'all', label: 'Everyone who plays', everyone: true, from: 1, to: 1 },
];

// What a prize is (0532). A mailed one is a claim code and the brand's own
// claim link: Hound never asks for an address.
const KINDS: { kind: PrizeKind; label: string }[] = [
  { kind: 'code', label: 'Code' },
  { kind: 'card', label: 'Gift card link' },
  { kind: 'ship', label: 'Mailed by the brand' },
];
const isGoal = (g: GiftDraft) => g.goal.trim() !== '';
const goalNum = (g: GiftDraft) => Number(g.goal.replace(/,/g, ''));

export function newGift(after?: GiftDraft[]): GiftDraft {
  const used = new Set((after ?? []).map((g) => (g.everyone ? 'all' : `${g.from}-${g.to}`)));
  const next = WHO.find((w) => !used.has(w.everyone ? 'all' : `${w.from}-${w.to}`)) ?? WHO[0];
  return {
    id: null,
    everyone: next.everyone,
    from: next.from,
    to: next.to,
    title: '',
    detail: '',
    link: '',
    shared: next.everyone,
    sharedCode: '',
    codesText: '',
    goal: '',
    kind: 'code',
    value: '',
    expires: '',
    countries: '',
  };
}

const splitCodes = (t: string) =>
  Array.from(new Set(t.split(/[\n,]+/).map((c) => c.trim()).filter(Boolean)));

export function giftsFromAdmin(list: AdminPrize[]): GiftDraft[] {
  return list.map((p) => ({
    id: p.id,
    everyone: p.everyone,
    from: p.from ?? 1,
    to: p.to ?? p.from ?? 1,
    title: p.title,
    detail: p.detail ?? '',
    link: p.link ?? '',
    shared: !!p.sharedCode,
    sharedCode: p.sharedCode ?? '',
    codesText: p.codes.join('\n'),
    goal: p.goal != null ? String(p.goal) : '',
    kind: p.kind ?? 'code',
    value: p.value != null ? String(p.value / 100) : '',
    expires: p.expires ?? '',
    countries: (p.countries ?? []).join(', '),
    winners: p.winners,
  }));
}

// A sentence to show, or null when it's fine to save.
export function giftsProblem(gifts: GiftDraft[] | undefined): string | null {
  for (const g of gifts ?? []) {
    if (!g.title.trim()) return 'Each sponsor prize needs what it is, like "$50 gift card".';
    if (g.link.trim() && !/^https:\/\/\S+$/.test(g.link.trim())) return 'A prize’s link must start with https://';
    const max = g.kind === 'card' ? 300 : 80;
    if (splitCodes(g.codesText).some((c) => c.length > max) || g.sharedCode.trim().length > max) return `A code is ${max} characters at most.`;
    if (isGoal(g) && !(goalNum(g) > 0)) return 'A goal is a number, like 20 (miles) or 100000 (steps).';
    if (g.value.trim() && !(Number(g.value.replace(/[$,]/g, '')) >= 0)) return 'A prize’s value is dollars, like 50.';
    if (g.expires.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(g.expires.trim())) return 'Use by is a date like 2027-02-28.';
    if (g.countries.trim() && !/^[A-Za-z]{2}(\s*,\s*[A-Za-z]{2})*$/.test(g.countries.trim())) return 'Countries are two letters each, like US, CA.';
  }
  if ((gifts ?? []).filter(isGoal).length > 3) return 'Three goal prizes at most.';
  return null;
}

// Saves the prizes once the Global is (and its sponsor). No sponsor: the
// prizes go too (any already given stay).
export async function saveDraftGifts(gifts: GiftDraft[] | undefined, challengeId: string, hasSponsor: boolean): Promise<void> {
  const list = hasSponsor ? (gifts ?? []) : [];
  await saveAdminSponsorPrizes(
    challengeId,
    list.map((g) => ({
      id: g.id,
      goal: isGoal(g) ? goalNum(g) : null,
      kind: g.kind,
      value: g.value.trim() ? Math.round(Number(g.value.replace(/[$,]/g, '')) * 100) : null,
      expires: g.expires.trim() || null,
      countries: g.countries.trim() ? g.countries.split(',').map((c) => c.trim().toUpperCase()) : null,
      everyone: isGoal(g) ? false : g.everyone,
      from: g.everyone || isGoal(g) ? null : g.from,
      to: g.everyone || isGoal(g) ? null : g.to,
      title: g.title.trim(),
      detail: g.detail.trim() || null,
      link: g.link.trim() || null,
      sharedCode: g.shared ? g.sharedCode.trim() || null : null,
      codes: g.shared ? [] : splitCodes(g.codesText),
    })),
  );
}

export async function draftGiftsFor(challengeId: string): Promise<GiftDraft[]> {
  return giftsFromAdmin(await getAdminSponsorPrizes(challengeId).catch(() => []));
}

export function SponsorPrizesEditor({ value, onChange }: { value: GiftDraft[]; onChange: (next: GiftDraft[]) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const set = (i: number, patch: Partial<GiftDraft>) => onChange(value.map((g, k) => (k === i ? { ...g, ...patch } : g)));

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>Prizes from the sponsor (optional)</Text>
      <Text style={styles.note}>
        A gift card for the winners, a code for everyone who plays, or up to three goals (reach 20 miles). Place prizes go out when the Global ends, goal prizes as they're reached, each with a push. Winners tick 18+ once before a code shows. Not on Paw Slots, Craps or Roulette. The sponsor sees counts only.
      </Text>
      {value.map((g, i) => {
        const codes = splitCodes(g.codesText).length;
        const places = g.everyone ? null : g.to - g.from + 1;
        const given = g.winners?.length ?? 0;
        return (
          <View key={g.id ?? `n${i}`} style={styles.gift}>
            <View style={styles.row}>
              <Text style={styles.label}>{isGoal(g) ? `Reach ${g.goal}` : prizeWho({ everyone: g.everyone, from: g.from, to: g.to })}</Text>
              <Pressable
                onPress={() => onChange(value.filter((_, k) => k !== i))}
                hitSlop={10}
                style={{ marginLeft: 'auto' }}
                accessibilityRole="button"
                accessibilityLabel={`Remove the ${prizeWho({ everyone: g.everyone, from: g.from, to: g.to })} prize`}
              >
                <TrashIcon size={18} color={withAlpha(colors.text, 0.5)} />
              </Pressable>
            </View>
            <View style={styles.chips}>
              {WHO.map((w) => {
                const on = !isGoal(g) && (w.everyone ? g.everyone : !g.everyone && g.from === w.from && g.to === w.to);
                return (
                  <Pressable
                    key={w.key}
                    onPress={() => set(i, { everyone: w.everyone, from: w.from, to: w.to, goal: '', shared: w.everyone ? true : g.shared })}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.bg }]}>{w.label}</Text>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => set(i, { goal: isGoal(g) ? g.goal : '20', everyone: false, shared: true })}
                style={[styles.chip, isGoal(g) && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: isGoal(g) }}
              >
                <Text style={[styles.chipText, isGoal(g) && { color: colors.bg }]}>Reach a goal</Text>
              </Pressable>
            </View>
            {isGoal(g) && (
              <TextField
                label="The goal (miles for a miles Distance or Journey, steps for a step race)"
                value={g.goal}
                onChangeText={(t: string) => set(i, { goal: t.replace(/[^\d.,]/g, '') || '0' })}
                keyboardType="decimal-pad"
                maxLength={9}
              />
            )}
            <View style={styles.chips}>
              {KINDS.map((k) => {
                const on = g.kind === k.kind;
                return (
                  <Pressable
                    key={k.kind}
                    onPress={() => set(i, { kind: k.kind, countries: k.kind === 'ship' && !g.countries.trim() ? 'US' : g.countries })}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.bg }]}>{k.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {g.kind === 'ship' && <Text style={styles.note}>Each winner gets a claim code and the brand’s link, and the brand mails it. Hound never asks for an address.</Text>}
            {g.kind === 'card' && <Text style={styles.note}>Paste each winner’s gift card link as their code (https://…), one a line.</Text>}
            <TextField label="What it is" value={g.title} onChangeText={(t: string) => set(i, { title: t })} placeholder="e.g. $50 gift card, or 15% off" maxLength={60} />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <TextField label="Value, $ (for taxes)" value={g.value} onChangeText={(t: string) => set(i, { value: t })} placeholder="50" keyboardType="decimal-pad" maxLength={9} />
              </View>
              <View style={{ flex: 1 }}>
                <TextField label="Use by (optional)" value={g.expires} onChangeText={(t: string) => set(i, { expires: t })} placeholder="2027-02-28" autoCorrect={false} maxLength={10} />
              </View>
            </View>
            <TextField
              label={g.kind === 'ship' ? 'Countries (US unless the brand ships elsewhere)' : 'Countries (blank: anywhere)'}
              value={g.countries}
              onChangeText={(t: string) => set(i, { countries: t })}
              placeholder={g.kind === 'ship' ? 'US' : 'e.g. US, CA'}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={60}
            />
            <TextField
              label="How to use it (optional)"
              value={g.detail}
              onChangeText={(t: string) => set(i, { detail: t })}
              placeholder="e.g. Use it at checkout by Jan 31"
              maxLength={200}
            />
            <TextField
              label="Where (optional; their link if blank)"
              value={g.link}
              onChangeText={(t: string) => set(i, { link: t })}
              placeholder="https://"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={300}
            />
            <View style={styles.chips}>
              {[
                { shared: false, label: g.kind === 'card' ? 'A link each' : 'A code each' },
                { shared: true, label: 'One code for all' },
              ].map((m) => {
                const on = g.shared === m.shared;
                return (
                  <Pressable
                    key={m.label}
                    onPress={() => set(i, { shared: m.shared })}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.bg }]}>{m.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {g.shared ? (
              <TextField label="The code" value={g.sharedCode} onChangeText={(t: string) => set(i, { sharedCode: t })} placeholder="e.g. HOUND15" autoCapitalize={g.kind === 'card' ? 'none' : 'characters'} autoCorrect={false} maxLength={g.kind === 'card' ? 300 : 80} />
            ) : (
              <>
                <TextField
                  label="Codes, one a line"
                  value={g.codesText}
                  onChangeText={(t: string) => set(i, { codesText: t })}
                  placeholder={g.kind === 'card' ? 'https://…\nhttps://…' : 'GIFT-1234\nGIFT-5678'}
                  autoCapitalize={g.kind === 'card' ? 'none' : 'characters'}
                  autoCorrect={false}
                  multiline
                />
                <Text style={[styles.note, places != null && codes < places && { color: colors.amber }]}>
                  {isGoal(g)
                    ? `${codes} ${codes === 1 ? 'code' : 'codes'}${given ? `, ${given} given` : ''}. One for each person who reaches it; a winner waiting gets the next one you add.`
                    : places != null
                    ? `${codes} ${codes === 1 ? 'code' : 'codes'} for ${places} ${places === 1 ? 'place' : 'places'}${given ? `, ${given} given` : ''}. A tie wins every place it’s in, so keep a spare or two; a winner waiting gets the next one you add.`
                    : `${codes} ${codes === 1 ? 'code' : 'codes'}${given ? `, ${given} given` : ''}. One for each player: you may need many.`}
                </Text>
              </>
            )}
            {given > 0 && (
              <View style={{ gap: 2 }}>
                {g.winners!.slice(0, 12).map((w, k) => (
                  <Text key={k} style={styles.note}>
                    {w.place != null ? `#${w.place} ` : ''}
                    {w.name} · {w.code ?? 'waiting for a code'}
                    {w.check ? ' · hasn’t ticked 18+ yet' : w.copied ? ' · copied' : w.seen ? ' · seen' : ''}
                  </Text>
                ))}
                {g.winners!.length > 12 && <Text style={styles.note}>and {g.winners!.length - 12} more</Text>}
              </View>
            )}
          </View>
        );
      })}
      {value.length < 12 && (
        <Pressable onPress={() => onChange([...value, newGift(value)])} style={styles.add} accessibilityRole="button">
          <PlusIcon size={16} color={colors.accentActive} weight="bold" />
          <Text style={styles.addText}>Add a sponsor prize</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    box: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    heading: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.7) },
    note: { fontSize: 12, lineHeight: 16, color: withAlpha(colors.text, 0.6) },
    gift: { gap: 8, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.04) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), justifyContent: 'center' },
    chipOn: { backgroundColor: colors.text, borderColor: colors.text },
    chipText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    add: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
    addText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.accentActive },
  });
}
