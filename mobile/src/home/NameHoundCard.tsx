import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { HoundArt } from '../kennel/HoundArt';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, withAlpha, type Palette } from '../theme/tokens';
import { nameHound, noteHoundIntro } from '../kennel/houndIntro';
import { sectionColor } from './sections';

// The first Today asks for the hound's name (0483, On7 on the design canvas;
// Steve, Dec 2026: "I like the On7 and how is asks for the hound's name on the
// first Today"). Classic shows it as a card under Your day; the yard opens it
// from the action under the yard (`NameHoundSheet`). Keep Scout keeps the name
// it has. Gold, like everything about your hound.
export function NameHoundCard({ current, onNamed }: { current: string; onNamed: (name: string) => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const tint = sectionColor('hound', mode);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => noteHoundIntro('name_seen'), []);

  const save = async (value: string | null) => {
    setSaving(true);
    try {
      onNamed(await nameHound(value));
    } catch (e) {
      Alert.alert('Your hound', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.card, { borderColor: withAlpha(tint, 0.5), backgroundColor: withAlpha(tint, 0.08) }]}>
      <View style={styles.top}>
        <HoundArt rank="pup" mood="happy" size={72} animate={false} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>Your hound needs a name</Text>
          <Text style={styles.sub}>It walks every step with you.</Text>
        </View>
      </View>
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder={current}
        maxLength={20}
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => name.trim() && save(name.trim())}
      />
      <Button label={saving ? 'Saving…' : 'Done'} variant="primary" block disabled={saving || !name.trim()} onPress={() => save(name.trim())} />
      <Pressable onPress={() => save(null)} disabled={saving} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'center' }}>
        <Text style={styles.keep}>Keep {current}</Text>
      </Pressable>
    </View>
  );
}

// The yard's way to it: the action under the yard opens the card over Today.
export function NameHoundSheet({ current, onNamed, onClose }: { current: string; onNamed: (name: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 32 }}>
          <NameHoundCard
            current={current}
            onNamed={(n) => {
              onNamed(n);
              onClose();
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderWidth: 1.5, borderRadius: radius.lg, padding: 16, gap: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    sub: { fontSize: 14, color: withAlpha(colors.text, 0.7) },
    keep: { fontSize: 14, color: colors.accentActive, fontFamily: font.headingSemibold },
  });
}
