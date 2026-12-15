import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, UsersThreeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { codePreview, joinWithCode, normCode, prettyCode, rivalryHex, setPendingCode, type CodePreview } from './rivalriesApi';

// "Got a team code?" (0411; Code1-2 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
// Type the six characters your captain shared and the team shows as you
// finish: who it is, who it's against, how many are in. Signed in, Join puts
// you on it. Signed out (from the sign-in screen, or a /r/ link), Join keeps
// the code on the phone and goes back to sign in; it's used the moment you're
// in, and the welcome wizard takes the fast lane to the team.
export function TeamCodeScreen({
  code: initial,
  signedIn,
  onBack,
  onJoined,
}: {
  code?: string;
  signedIn: boolean;
  onBack: () => void;
  onJoined: (rivalryId: string) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [code, setCode] = useState(prettyCode(initial ?? ''));
  const [preview, setPreview] = useState<CodePreview | null>(null);
  const [looking, setLooking] = useState(false);
  const [miss, setMiss] = useState(false);
  const [joining, setJoining] = useState(false);

  const c = normCode(code);
  useEffect(() => {
    setMiss(false);
    if (c.length !== 6) {
      setPreview(null);
      return;
    }
    let live = true;
    setLooking(true);
    codePreview(c)
      .then((p) => {
        if (!live) return;
        setPreview(p);
        setMiss(!p);
      })
      .catch(() => live && setMiss(true))
      .finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [c]);

  const join = async () => {
    if (!preview) return;
    if (!signedIn) {
      await setPendingCode(c, preview).catch(() => {});
      onBack();
      return;
    }
    setJoining(true);
    try {
      const r = await joinWithCode(c);
      onJoined(r.rivalry_id);
    } catch (e) {
      Alert.alert('Couldn’t join', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setJoining(false);
    }
  };

  const hex = rivalryHex(preview?.color);
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {signedIn ? (
          <BackRow label="Back" onBack={onBack} />
        ) : (
          <View style={{ alignSelf: 'flex-start' }}>
            <Button label="Back" variant="ghost" small icon={<ArrowLeftIcon size={13} color={colors.accent} />} onPress={onBack} />
          </View>
        )}
        <Text style={text.h2}>Got a team code?</Text>
        <Text style={styles.note}>Your captain shared six letters and numbers. Enter them to join your team.</Text>
        <View style={styles.codeRow}>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(prettyCode(t))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus={!initial}
            maxLength={7}
            placeholder="ABC-123"
            placeholderTextColor={withAlpha(colors.text, 0.3)}
            style={styles.input}
            accessibilityLabel="Team code"
          />
          {looking ? <ActivityIndicator color={colors.accent} /> : null}
        </View>
        {miss && <Text style={styles.miss}>That code doesn’t match a team. Check it with your captain.</Text>}
        {preview && (
          <View style={[styles.preview, { borderColor: withAlpha(hex, 0.6) }]}>
            <View style={[styles.band, { backgroundColor: hex }]}>
              <Text style={styles.bandKicker}>{preview.rivalry.toUpperCase()}</Text>
              <Text style={styles.bandSide}>{preview.side}</Text>
            </View>
            <View style={{ padding: 14, gap: 10 }}>
              <View style={styles.vsRow}>
                <Text style={styles.small}>Against</Text>
                {preview.others.map((o) => (
                  <View key={o.name} style={[styles.chip, { backgroundColor: rivalryHex(o.color) }]}>
                    <Text style={styles.chipText}>{o.name}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.vsRow}>
                <UsersThreeIcon size={16} color={withAlpha(colors.text, 0.6)} />
                <Text style={styles.small}>
                  {preview.teammates === 1 ? '1 teammate is in' : `${preview.teammates} teammates are in`}
                  {preview.phase === 'upcoming' ? ` · starts ${shortDate(preview.starts_on)}` : ' · on now'}
                </Text>
              </View>
              <Text style={styles.small}>Your team’s score is its average Move points a member: every walk, run and workout counts.</Text>
              <Button
                label={joining ? 'Joining…' : signedIn ? `Join ${preview.side}` : `Join ${preview.side}: sign in next`}
                block
                disabled={joining}
                onPress={join}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export function shortDate(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 48 },
    note: { fontSize: 14, color: withAlpha(colors.text, 0.65) },
    codeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.18),
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
    },
    input: { flex: 1, fontSize: 26, fontFamily: font.heading, letterSpacing: 4, color: colors.text, paddingVertical: 12 },
    miss: { fontSize: 13, color: colors.amber },
    preview: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', backgroundColor: colors.surface },
    band: { paddingHorizontal: 16, paddingVertical: 14 },
    bandKicker: { color: 'rgba(255,255,255,0.85)', fontSize: 11, letterSpacing: 1, fontFamily: font.headingSemibold },
    bandSide: { color: '#fff', fontSize: 26, fontFamily: font.heading },
    vsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    chipText: { color: '#fff', fontSize: 13, fontFamily: font.headingSemibold },
    small: { fontSize: 13.5, color: withAlpha(colors.text, 0.7) },
  });
}
