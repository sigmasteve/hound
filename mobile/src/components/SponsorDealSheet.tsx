import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { DEAL_STATUS_WORD, deleteSponsorDeal, saveSponsorDeal, type DealStatus } from '../sponsors/sponsorMoney';

// What a sponsor paid for one thing (0371): a game's campaign, a Global, or
// a payment on its own (a package). Agreed, invoiced or paid, with the dates
// and a note. Admin only.

export interface DealTarget {
  sponsorId: string;
  // What it's for, as the sheet's title ("Hound Range", "December Steps").
  title: string;
  campaignId?: string | null;
  challengeId?: string | null;
  // An existing price to change.
  dealId?: string | null;
  label?: string | null;
  amount?: number | null; // cents
  status?: DealStatus | null;
  invoicedOn?: string | null;
  paidOn?: string | null;
  note?: string | null;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s.trim());

export function SponsorDealSheet({ target, onClose, onSaved }: { target: DealTarget | null; onClose: () => void; onSaved: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<DealStatus>('agreed');
  const [invoicedOn, setInvoicedOn] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const other = !!target && !target.campaignId && !target.challengeId;

  useEffect(() => {
    if (!target) return;
    setAmount(target.amount != null ? String(target.amount / 100) : '');
    setStatus(target.status ?? 'agreed');
    setInvoicedOn(target.invoicedOn ?? '');
    setPaidOn(target.paidOn ?? '');
    setLabel(target.label ?? '');
    setNote(target.note ?? '');
  }, [target]);

  const pick = (s: DealStatus) => {
    setStatus(s);
    if (s !== 'agreed' && !invoicedOn) setInvoicedOn(today());
    if (s === 'paid' && !paidOn) setPaidOn(today());
  };

  const save = async () => {
    if (!target) return;
    const v = Number(amount.replace(/[$,\s]/g, ''));
    if (!amount.trim() || !Number.isFinite(v) || v < 0) return Alert.alert('Price', 'Enter what they paid, in dollars.');
    if (other && !label.trim()) return Alert.alert('Price', 'Say what this payment was for.');
    if (invoicedOn.trim() && !isDate(invoicedOn)) return Alert.alert('Price', 'Write the invoice date as 2026-12-10.');
    if (paidOn.trim() && !isDate(paidOn)) return Alert.alert('Price', 'Write the paid date as 2026-12-10.');
    setBusy(true);
    try {
      await saveSponsorDeal({
        id: target.dealId ?? null,
        sponsorId: target.sponsorId,
        campaignId: target.campaignId ?? null,
        challengeId: target.challengeId ?? null,
        label: other ? label.trim() : null,
        amount: Math.round(v * 100) / 100,
        status,
        invoicedOn: invoicedOn.trim() || null,
        paidOn: status === 'paid' ? paidOn.trim() || null : null,
        note: note.trim() || null,
      });
      onSaved();
      onClose();
    } catch (e) {
      Alert.alert('Couldn’t save the price', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!target?.dealId) return;
    Alert.alert('Take the price off?', `${target.title} will show no price.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Take it off',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSponsorDeal(target.dealId!);
            onSaved();
            onClose();
          } catch (e) {
            Alert.alert('Couldn’t take it off', e instanceof Error ? e.message : 'Try again.');
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={!!target} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={text.h4}>{target?.dealId ? 'Their price' : 'Set their price'}</Text>
            <Text style={styles.note}>{other ? 'A payment not tied to one game, like a package.' : `For ${target?.title ?? ''}.`}</Text>
            {other && <TextField label="What it was for" value={label} onChangeText={setLabel} placeholder="e.g. Holiday package" maxLength={60} />}
            <TextField label="What they paid (dollars)" value={amount} onChangeText={setAmount} placeholder="e.g. 500" keyboardType="decimal-pad" maxLength={12} />
            <View style={styles.chips}>
              {(['agreed', 'invoiced', 'paid'] as DealStatus[]).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => pick(s)}
                  style={[styles.chip, status === s && styles.chipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: status === s }}
                >
                  <Text style={[styles.chipText, status === s && { color: colors.bg }]}>{DEAL_STATUS_WORD[s]}</Text>
                </Pressable>
              ))}
            </View>
            {status !== 'agreed' && (
              <TextField label="Invoiced on" value={invoicedOn} onChangeText={setInvoicedOn} placeholder="2026-12-10" autoCapitalize="none" maxLength={10} />
            )}
            {status === 'paid' && <TextField label="Paid on" value={paidOn} onChangeText={setPaidOn} placeholder="2026-12-10" autoCapitalize="none" maxLength={10} />}
            <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Invoice 1042, net 30" maxLength={200} />
            <Text style={styles.note}>Only admins see prices. Share PDF can include them, for the sponsor.</Text>
            <View style={styles.row}>
              <Button label="Cancel" variant="ghost" onPress={onClose} />
              {target?.dealId ? <Button label="Take off" variant="ghost" onPress={remove} /> : null}
              <View style={{ flex: 1 }} />
              <Button label={busy ? 'Saving…' : 'Save'} variant="primary" disabled={busy} onPress={() => void save()} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { maxHeight: '88%', padding: 18, paddingBottom: 30, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.bg },
    note: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.62) },
    chips: { flexDirection: 'row', gap: 8 },
    chip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    chipOn: { backgroundColor: colors.text, borderColor: colors.text },
    chipText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  });
}
