import React, { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { TextField } from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { getOrganization, leaveOrganization, redeemOrganizationInvite } from '../organizations/supabaseOrganizations';
import type { Organization } from '../organizations/types';
import { useTheme } from '../theme/ThemeContext';
import { makeSettingsStyles } from './settingsStyles';
import { SettingsFrame } from './SettingsFrame';
import { PAGE_TITLE } from './pages';

// Settings → Organization — see GitHub issue #158. No org yet shows a
// join-by-code form (redeem_organization_invite); already in one shows who
// and a way out (leave_organization). Managing an org you admin (invite
// code, members, labels) lives in OrgDetailScreen instead.
export function OrganizationPage() {
  const { user, updateUser } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);
  const [org, setOrg] = useState<Organization | null>(null);
  const [orgLoadError, setOrgLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.organizationId) {
        setOrg(null);
        return;
      }
      getOrganization(user.organizationId)
        .then(setOrg)
        .catch((e) => setOrgLoadError(e instanceof Error ? e.message : 'Could not load your organization.'));
    }, [user?.organizationId]),
  );

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const submitJoin = async () => {
    const code = inviteCodeInput.trim();
    if (!code) {
      setJoinError('Enter an invite code.');
      return;
    }
    setJoinError(null);
    setJoining(true);
    try {
      const organizationId = await redeemOrganizationInvite(code);
      const joined = await getOrganization(organizationId);
      setOrg(joined);
      setInviteCodeInput('');
      updateUser({ organizationId, orgRole: 'member' });
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not join with that code.');
    } finally {
      setJoining(false);
    }
  };

  const [leaving, setLeaving] = useState(false);
  const confirmLeave = () => {
    Alert.alert(
      `Leave ${org?.name ?? 'this organization'}?`,
      "You'll need a new invite code to join again — challenges and friends you already have are unaffected.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            setLeaving(true);
            try {
              await leaveOrganization();
              setOrg(null);
              updateUser({ organizationId: null, orgRole: null });
            } catch (e) {
              Alert.alert('Could not leave', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setLeaving(false);
            }
          },
        },
      ],
    );
  };

  if (!user) return <SettingsFrame title={PAGE_TITLE.org}>{null}</SettingsFrame>;
  return (
    <SettingsFrame title={PAGE_TITLE.org}>
      <Card style={{ gap: 14 }} elevated={false}>
        {user.organizationId ? (
          <>
            {orgLoadError && <Text style={styles.footNoteError}>{orgLoadError}</Text>}
            {org ? (
              <Text style={styles.footNote}>
                You&rsquo;re a {user.orgRole === 'admin' ? 'admin' : 'member'} of {org.name} (
                {org.kind === 'school' ? 'school' : 'company'}).
              </Text>
            ) : (
              !orgLoadError && <Text style={styles.footNote}>Loading…</Text>
            )}
            <Button
              label={leaving ? 'Leaving…' : 'Leave organization'}
              small
              variant="secondary"
              disabled={leaving}
              onPress={confirmLeave}
            />
          </>
        ) : (
          <>
            <Text style={styles.footNote}>Have an invite code from a school or company? Enter it here to join.</Text>
            <TextField
              label="Invite code"
              value={inviteCodeInput}
              onChangeText={setInviteCodeInput}
              placeholder="e.g. 7K3PQMXR"
              autoCapitalize="characters"
              autoCorrect={false}
              error={joinError ?? undefined}
            />
            <Button
              label={joining ? 'Joining…' : 'Join'}
              variant="secondary"
              small
              disabled={joining || !inviteCodeInput.trim()}
              onPress={submitJoin}
            />
          </>
        )}
      </Card>
    </SettingsFrame>
  );
}
