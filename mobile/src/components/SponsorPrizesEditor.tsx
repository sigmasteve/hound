import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlusIcon, TrashIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getAdminSponsorPrizes, prizeWho, saveAdminSponsorPrizes, type AdminPrize, type AdminPrizeWinner } from '../sponsors/sponsorPrizes';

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

export function newGift(after?: GiftDraft[]): GiftDraft {
  const used = new Set((after ?? []).map((g) => (g.everyone ? 'all' : `${g.from}-${g.to}`)));
  const next = WHO.find((w) => !used.has(w.everyone ? 'all' : `${w.from}-${w.to}`)) ?? WHO[0];
  return { id: null, everyone: next.everyone, from: next.from, to: next.to, title: '', detail: '', link: '', shared: next.everyone, sharedCode: '', codesText: '' };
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
    winners: p.winners,
  }));
}

// A sentence to show, or null when it's fine to save.
export function giftsProblem(gifts: GiftDraft[] | undefined): string | null {
  for (const g of gifts ?? []) {
    if (!g.title.trim()) return 'Each sponsor prize needs what it is, like "$50 gift card".';
    if (g.link.trim() && !/^https:\/\/\S+$/.test(g.link.trim())) return 'A prize’s link must start with https://';
    if (splitCodes(g.codesText).some((c) => c.length > 80)) return 'A code is 80 characters at most.';
  }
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
      everyone: g.everyone,
      from: g.everyone ? null : g.from,
      to: g.everyone ? null : g.to,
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
        A gift card for the winners, or a code for everyone who plays. Each winner sees their code here when the Global ends, with a push. The sponsor sees counts only.
      </Text>
      {value.map((g, i) => {
        const codes = splitCodes(g.codesText).length;
        const places = g.everyone ? null : g.to - g.from + 1;
        const given = g.winners?.length ?? 0;
        return (
          <View key={g.id ?? `n${i}`} style={styles.gift}>
            <View style={styles.row}>
              <Text style={styles.label}>{prizeWho(g)}</Text>
              <Pressable
                onPress={() => onChange(value.filter((_, k) => k !== i))}
                hitSlop={10}
                style={{ marginLeft: 'auto' }}
                accessibilityRole="button"
                accessibilityLabel={`Remove the ${prizeWho(g)} prize`}
              >
                <TrashIcon size={18} color={withAlpha(colors.text, 0.5)} />
              </Pressable>
            </View>
            <View style={styles.chips}>
              {WHO.map((w) => {
                const on = w.everyone ? g.everyone : !g.everyone && g.from === w.from && g.to === w.to;
                return (
                  <Pressable
                    key={w.key}
                    onPress={() => set(i, { everyone: w.everyone, from: w.from, to: w.to, shared: w.everyone ? true : g.shared })}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.bg }]}>{w.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField label="What it is" value={g.title} onChangeText={(t: string) => set(i, { title: t })} placeholder="e.g. $50 gift card, or 15% off" maxLength={60} />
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
                { shared: false, label: 'A code each' },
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
              <TextField label="The code" value={g.sharedCode} onChangeText={(t: string) => set(i, { sharedCode: t })} placeholder="e.g. HOUND15" autoCapitalize="characters" autoCorrect={false} maxLength={80} />
            ) : (
              <>
                <TextField
                  label="Codes, one a line"
                  value={g.codesText}
                  onChangeText={(t: string) => set(i, { codesText: t })}
                  placeholder={'GIFT-1234\nGIFT-5678'}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  multiline
                />
                <Text style={[styles.note, places != null && codes < places && { color: colors.amber }]}>
                  {places != null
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
                    {w.copied ? ' · copied' : w.seen ? ' · seen' : ''}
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
