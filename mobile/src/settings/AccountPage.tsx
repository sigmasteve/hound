import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SignOutIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ToggleRow } from '../components/Selectable';
import { TextField } from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import type { AuthProviderId } from '../auth/types';
import { isSupabaseConfigured } from '../lib/supabase';
import { setMyName, setUseUsername, setUsername, USERNAME_FORMAT, chooseUsername } from '../profiles/supabaseProfile';
import { getMyEquippedCosmetics, type EquippedCosmetics } from '../cosmetics/cosmeticsApi';
import { getDiscoverable, setDiscoverable } from '../friends/discovery';
import { useTheme } from '../theme/ThemeContext';
import { makeSettingsStyles } from './settingsStyles';
import { SettingsFrame } from './SettingsFrame';
import { PAGE_TITLE } from './pages';

export const PROVIDER_LABEL: Record<AuthProviderId, string> = {
  google: 'Google',
  facebook: 'Facebook',
  apple: 'Apple',
  email: 'Email & password',
};

// Settings → Account & profile: who you're signed in as (Log out), your
// name, your username and whether Find people shows you (it was the account
// row and the Profile card).
export function AccountPage() {
  const { user, signOut, updateUser } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);

  // Null until it resolves: the Avatar keeps its plain default look till then.
  const [equipped, setEquipped] = useState<EquippedCosmetics | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) {
        setEquipped(null);
        return;
      }
      getMyEquippedCosmetics(user.id)
        .then(setEquipped)
        .catch(() => setEquipped(null));
    }, [user?.id]),
  );

  // Seeded from the signed-in user: profiles.username / use_username
  // (0030_username.sql) already come back on sign-in.
  const [usernameInput, setUsernameInput] = useState(user?.username ?? '');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);
  const [savingUseUsername, setSavingUseUsername] = useState(false);

  // Your name, as friends see it (0119_set_my_name.sql).
  const [nameInput, setNameInput] = useState(user?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const saveName = async () => {
    setNameError(null);
    setSavingName(true);
    try {
      const saved = await setMyName(nameInput);
      setNameInput(saved.name);
      updateUser({
        name: saved.name,
        initials: saved.initials,
        needsName: false,
      });
    } catch (e) {
      setNameError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingName(false);
    }
  };

  const saveUsername = async () => {
    if (!user?.id) return;
    const trimmed = usernameInput.trim();
    if (trimmed && !USERNAME_FORMAT.test(trimmed)) {
      setUsernameError('3–20 letters, numbers, or underscores.');
      return;
    }
    setUsernameError(null);
    setSavingUsername(true);
    try {
      // A first username turns itself on for challenges (chooseUsername);
      // changing an existing one leaves that switch as it was.
      const first = !!trimmed && !user.username;
      if (first) await chooseUsername(user.id, trimmed);
      else await setUsername(user.id, trimmed || null);
      // Clearing the username turns "use it in challenges" back off too.
      if (!trimmed && user.useUsername) await setUseUsername(user.id, false);
      updateUser({
        username: trimmed || null,
        useUsername: first ? true : trimmed ? user.useUsername : false,
      });
    } catch (e) {
      setUsernameError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingUsername(false);
    }
  };

  const toggleUseUsername = async (next: boolean) => {
    if (!user?.id) return;
    setSavingUseUsername(true);
    try {
      await setUseUsername(user.id, next);
      updateUser({ useUsername: next });
    } catch {
      // No error UI for this toggle, like every plain on/off preference here.
    } finally {
      setSavingUseUsername(false);
    }
  };

  // Whether this account shows up in Friends → Find people (0080). Null
  // until loaded, or before 0080 has run: the toggle stays hidden then.
  const [discoverable, setDiscoverableState] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getDiscoverable(user.id).then(setDiscoverableState);
  }, [user?.id]);
  const toggleDiscoverable = (next: boolean) => {
    if (!user?.id) return;
    setDiscoverableState(next);
    setDiscoverable(user.id, next).catch(() => setDiscoverableState(!next));
  };

  return (
    <SettingsFrame title={PAGE_TITLE.account}>
      {user && (
        <Card style={styles.accountRow} elevated={false}>
          <Avatar
            initials={user.initials}
            tint={colors.accent800}
            size={40}
            fontSize={14}
            frameId={equipped?.frameId}
            backgroundId={equipped?.backgroundId}
            iconId={equipped?.iconId}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.sourceName}>{user.name}</Text>
            <Text style={styles.footNote}>
              {user.email} · Signed in with {PROVIDER_LABEL[user.provider]}
            </Text>
          </View>
          <Button
            label="Log out"
            small
            icon={<SignOutIcon size={14} color={colors.text} />}
            onPress={() =>
              Alert.alert('Log out?', 'You can sign back in any time.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Log out', style: 'destructive', onPress: signOut },
              ])
            }
          />
        </Card>
      )}

      {isSupabaseConfigured && user && (
        <Card style={{ gap: 14 }} elevated={false}>
          <Text style={styles.subheading}>Name</Text>
          <Text style={styles.footNote}>
            Your name is what friends see, and everyone else unless you use a username.
          </Text>
          <TextField
            label="Name"
            value={nameInput}
            onChangeText={(v: string) => {
              setNameInput(v);
              setNameError(null);
            }}
            placeholder="Jordan Lee"
            maxLength={40}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            error={nameError ?? undefined}
          />
          <Button
            label={savingName ? 'Saving…' : 'Save name'}
            variant="secondary"
            small
            disabled={savingName || !nameInput.trim() || nameInput.trim() === user.name}
            onPress={saveName}
          />
          <Text style={styles.subheading}>Username</Text>
          <Text style={styles.footNote}>
            Show a username instead of your real name in challenge leaderboards and invites.
          </Text>
          <TextField
            label="Username"
            value={usernameInput}
            onChangeText={setUsernameInput}
            placeholder="NightRunner99"
            maxLength={20}
            autoCapitalize="none"
            autoCorrect={false}
            error={usernameError ?? undefined}
          />
          <Button
            label={savingUsername ? 'Saving…' : 'Save username'}
            variant="secondary"
            small
            disabled={savingUsername || usernameInput.trim() === (user.username ?? '')}
            onPress={saveUsername}
          />
          {user.username ? (
            <ToggleRow
              label="Use username in challenges"
              note={savingUseUsername ? 'Saving…' : 'Instead of your real name'}
              value={!!user.useUsername}
              onChange={toggleUseUsername}
            />
          ) : (
            <Text style={styles.footNote}>Set a username above to enable this.</Text>
          )}
          {discoverable !== null && (
            <ToggleRow
              label="Show me in Find people"
              note={discoverable ? 'Friends can search for you' : 'Hidden from search'}
              value={discoverable}
              onChange={toggleDiscoverable}
            />
          )}
        </Card>
      )}
    </SettingsFrame>
  );
}
