import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { PawPrintIcon, PersonSimpleIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useGolfer, type GolferGame, type GolferKind, type GolferTone } from '../three/golferPref';

// Who swings in 3D (Golf, Putt-Putt, Hound Range): a small pill over the
// game's view that opens the choice: your hound, a man or a woman (each in
// a cap), with a skin tone. The same choice in all three games, kept on the phone.

// The tones (golfer3d.ts's SKIN, repeated here so this screen needn't load three).
const LABEL: Record<GolferKind, string> = { hound: 'Your hound', man: 'A man', woman: 'A woman' };
const SHORT: Record<GolferKind, string> = { hound: 'Hound', man: 'Man', woman: 'Woman' };
const TONES: Record<GolferTone, string> = { 1: '#f3d2b6', 2: '#e0b08a', 3: '#c58a5f', 4: '#8f5b3a', 5: '#5e3a24' };

export function GolferPicker({ game, style }: { game: GolferGame; style?: object }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [pref, setPref] = useGolfer();
  const [open, setOpen] = useState(false);
  const pick = (kind: GolferKind, tone: GolferTone = pref.tone) => setPref({ kind, tone }, game);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={[styles.pill, style]}
        accessibilityRole="button"
        accessibilityLabel={`Who swings: ${LABEL[pref.kind]}. Change`}
      >
        {pref.kind !== 'hound' ? <PersonSimpleIcon size={14} color="#fff" weight="bold" /> : <PawPrintIcon size={14} color="#fff" weight="fill" />}
        <Text style={styles.pillText}>{SHORT[pref.kind]} ▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.title}>Who swings?</Text>
            <Text style={styles.note}>The same in Golf, Putt-Putt, Hound Range, the Home Run Derby, Baseball and H-O-R-S-E. Only the picture changes: every shot and swing plays the same.</Text>
            <View style={styles.row}>
              {(['hound', 'man', 'woman'] as GolferKind[]).map((k) => {
                const on = pref.kind === k;
                return (
                  <Pressable key={k} onPress={() => pick(k)} style={[styles.opt, on && styles.optOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                    {k !== 'hound' ? (
                      <PersonSimpleIcon size={30} color={on ? colors.accentActive : colors.text} weight="bold" />
                    ) : (
                      <PawPrintIcon size={30} color={on ? colors.accentActive : colors.text} weight="fill" />
                    )}
                    <Text style={[styles.optText, on && { color: colors.accentActive }]}>{LABEL[k]}</Text>
                  </Pressable>
                );
              })}
            </View>
            {pref.kind !== 'hound' && (
              <>
                <Text style={styles.label}>Skin tone</Text>
                <View style={styles.tones}>
                  {([1, 2, 3, 4, 5] as GolferTone[]).map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => pick(pref.kind, t)}
                      style={[styles.tone, { backgroundColor: TONES[t] }, pref.tone === t && { borderColor: colors.accent }]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: pref.tone === t }}
                      accessibilityLabel={`Skin tone ${t} of 5`}
                    />
                  ))}
                </View>
              </>
            )}
            <Pressable onPress={() => setOpen(false)} style={styles.done} accessibilityRole="button">
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    pill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(20,28,40,0.7)' },
    pillText: { color: '#fff', fontSize: 12, fontFamily: font.headingSemibold },
    scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 32, gap: 12 },
    title: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    row: { flexDirection: 'row', gap: 10 },
    opt: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 16, borderRadius: 14, borderWidth: 2, borderColor: withAlpha(colors.text, 0.12), backgroundColor: colors.surface },
    optOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    optText: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    label: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    tones: { flexDirection: 'row', gap: 12 },
    tone: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent' },
    done: { minHeight: 48, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    doneText: { color: '#fff', fontSize: 16, fontFamily: font.headingSemibold },
  });
}
