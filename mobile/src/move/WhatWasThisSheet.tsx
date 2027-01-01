import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeartbeatIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { fmtPts } from './move';
import type { MoveItem } from './moveApi';
import { LABEL_KINDS, LABEL_NAME_MAX, setWorkoutLabel } from './workoutLabels';

const FIRST = 12;

// "What was this?" (0547): a name, a kind, or both, for a workout that came
// from Health as "Other". Save stays in view while the kinds scroll.
export function WhatWasThisSheet({
  item,
  recent,
  onClose,
  onSaved,
}: {
  item: MoveItem;
  recent: { name: string; kind: string | null }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const had = !!item.label || !!item.labelKind;
  const [name, setName] = useState(item.label ?? '');
  const [kind, setKind] = useState<string | null>(item.labelKind);
  const [more, setMore] = useState(() => LABEL_KINDS.findIndex((k) => k.id === item.labelKind) >= FIRST);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = more ? LABEL_KINDS : LABEL_KINDS.slice(0, FIRST);

  const save = async (n: string | null, k: string | null) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await setWorkoutLabel(item.sourceId, n, k);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.back}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={text.h4}>What was this?</Text>
              <Text style={styles.small}>
                {item.minutes} min · {item.app ?? 'Watch or Health'}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close this sheet">
              <XIcon size={18} color={withAlpha(colors.text, 0.6)} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            {!had && recent.length > 0 && (
              <View style={styles.chips}>
                {recent.map((r) => (
                  <Pressable
                    key={r.name}
                    onPress={() => {
                      setName(r.name);
                      setKind(r.kind);
                    }}
                    style={[styles.chip, styles.again]}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.name} again`}
                  >
                    <Text style={[styles.chipText, { color: colors.accentActive }]} numberOfLines={1}>
                      ↻ {r.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <TextField
              label="Name (optional)"
              value={name}
              onChangeText={setName}
              placeholder="Digging in the yard"
              maxLength={LABEL_NAME_MAX}
              returnKeyType="done"
            />
            <Text style={styles.label}>Kind</Text>
            <View style={styles.chips}>
              {shown.map((k) => {
                const on = kind === k.id;
                return (
                  <Pressable
                    key={k.id}
                    onPress={() => setKind(on ? null : k.id)}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.accentActive, fontFamily: font.headingSemibold }]}>{k.label}</Text>
                  </Pressable>
                );
              })}
              {!more && (
                <Pressable onPress={() => setMore(true)} style={styles.chip} accessibilityRole="button" accessibilityLabel="More kinds">
                  <Text style={styles.chipText}>More ›</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
          <View style={styles.pts}>
            <HeartbeatIcon size={16} color={withAlpha(colors.text, 0.6)} weight="bold" />
            <Text style={[styles.small, { flex: 1 }]}>{item.effort ? 'From your heart rate' : 'Move points'}</Text>
            <Text style={styles.strong}>{fmtPts(item.pts)}, no change</Text>
          </View>
          {error && <Text style={[styles.small, { color: colors.amber }]}>{error}</Text>}
          <Button label={saving ? 'Saving…' : 'Save'} variant="primary" block disabled={saving || (!name.trim() && !kind)} onPress={() => save(name.trim() || null, kind)} />
          {had && (
            <Pressable onPress={() => save(null, null)} disabled={saving} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'center' }}>
              <Text style={styles.small}>Back to “{item.name}”</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    back: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 18,
      gap: 12,
      maxHeight: '90%',
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    label: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    strong: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { borderRadius: 18, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), paddingVertical: 8, paddingHorizontal: 13, maxWidth: '100%' },
    chipOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.16) },
    again: { borderColor: withAlpha(colors.accent, 0.5) },
    chipText: { fontSize: 14, color: colors.text },
    pts: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12, backgroundColor: withAlpha(colors.text, 0.06) },
  });
}
