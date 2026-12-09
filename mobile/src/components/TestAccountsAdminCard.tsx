import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getTestAccounts, isTestAccount, setTestAccount, type TestAccount, type TestAccounts } from '../admin/testAccounts';

// Admin → Overview → Status → Test accounts (0319): the ones marked, and
// the new ones that look like Google Play's pre-launch robots (check them
// against Play Console → Test and release → Pre-launch report first).

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function TestAccountsAdminCard({ onChanged }: { onChanged?: (t: TestAccounts) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<TestAccounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getTestAccounts()
      .then((t) => {
        setData(t);
        setError(null);
        changed.current?.(t);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load test accounts.'));
  }, []);
  useFocusEffect(load);

  const flip = (p: TestAccount, isTest: boolean) => {
    setBusy(p.id);
    setTestAccount(p.id, isTest)
      .then(({ leftGlobals }) => {
        if (isTest && leftGlobals > 0) Alert.alert('Test account', `${p.name} is out of ${leftGlobals} Global${leftGlobals === 1 ? '' : 's'}.`);
        load();
      })
      .catch((e) => Alert.alert('Test account', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setBusy(null));
  };

  const person = (p: TestAccount, isTest: boolean) => (
    <View key={p.id} style={styles.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.value} numberOfLines={1}>
          {p.name}
        </Text>
        <Text style={styles.label} numberOfLines={1}>
          {p.email}
        </Text>
        <Text style={styles.label}>
          Joined {when(p.createdAt)}
          {p.platform ? ` · ${p.platform === 'ios' ? 'iPhone' : p.platform === 'android' ? 'Android' : p.platform}${p.version ? ` ${p.version}` : ''}` : ''}
          {isTest && p.markedAt ? ` · marked ${when(p.markedAt)}` : ''}
        </Text>
      </View>
      <Pressable
        onPress={() => flip(p, !isTest)}
        disabled={busy === p.id}
        style={({ pressed }) => [styles.btn, isTest ? styles.btnQuiet : { backgroundColor: colors.accent }, (pressed || busy === p.id) && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`${isTest ? 'Unmark' : 'Mark'} ${p.name} as a test account`}
      >
        <Text style={[styles.btnText, isTest ? { color: colors.text } : { color: '#fff' }]}>{isTest ? 'Unmark' : 'Mark as test'}</Text>
      </Pressable>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Test accounts</Text>
      <Text style={styles.footNote}>
        Uploading an Android build to Google Play runs its pre-launch report: a robot on Google&rsquo;s test phones taps through Hound, and
        &ldquo;Continue with Google&rdquo; makes real accounts. A test account is out of Globals (and can&rsquo;t join one), the user count,
        engagement, the step rank and friend suggestions. Check Play Console → Test and release → Pre-launch report before marking.
      </Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <Text style={[styles.label, { marginTop: 4 }]}>Look like a robot&rsquo;s ({data.maybe.length}): name.12345@gmail.com, no steps</Text>
          {data.maybe.length === 0 ? <Text style={styles.footNote}>None right now.</Text> : data.maybe.map((p) => person(p, false))}
          <Text style={[styles.label, { marginTop: 8 }]}>Marked ({data.marked.length})</Text>
          {data.marked.length === 0 ? <Text style={styles.footNote}>None yet.</Text> : data.marked.map((p) => person(p, true))}
        </>
      )}
    </Card>
  );
}

// On a person's page: the switch.
export function TestAccountSwitch({ userId, name, onChanged }: { userId: string; name: string; onChanged?: (isTest: boolean) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;
  useFocusEffect(
    useCallback(() => {
      isTestAccount(userId).then((v) => {
        setOn(v);
        if (v !== null) changed.current?.(v);
      });
    }, [userId]),
  );
  if (on === null) return null;
  const flip = (v: boolean) => {
    setBusy(true);
    setTestAccount(userId, v)
      .then(({ leftGlobals }) => {
        setOn(v);
        changed.current?.(v);
        if (v && leftGlobals > 0) Alert.alert('Test account', `${name} is out of ${leftGlobals} Global${leftGlobals === 1 ? '' : 's'}.`);
      })
      .catch((e) => Alert.alert('Test account', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setBusy(false));
  };
  return (
    <Card style={{ gap: 8, padding: 18 }} elevated={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[text.h4, { flex: 1 }]}>Test account</Text>
        <Switch value={on} onValueChange={flip} disabled={busy} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
      </View>
      <Text style={styles.footNote}>
        For accounts Google Play&rsquo;s pre-launch robots make. Out of Globals (and can&rsquo;t join one), the user count, engagement, the
        step rank and friend suggestions. Unmarking counts them again; it doesn&rsquo;t rejoin Globals.
      </Text>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    btn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    btnQuiet: { borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    btnText: { fontFamily: font.headingSemibold, fontSize: 13 },
  });
}
