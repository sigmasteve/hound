import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  BellIcon,
  BuildingsIcon,
  CaretRightIcon,
  CheckSquareIcon,
  HouseIcon,
  PawPrintIcon,
  TextAaIcon,
  UserCircleIcon,
  UsersThreeIcon,
  WatchIcon,
} from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { TEXT_SIZES, useTextSize } from '../theme/textSize';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { APP_VERSION, runningOnLabel } from '../lib/appVersion';
import { deleteMyAccount } from '../auth/deleteAccount';
import { AvatarSheet } from '../dogPhotos/AvatarSheet';
import { useDistanceUnit } from '../units/distance';
import { useMyUses } from '../onboarding/myUses';
import { USE_CHOICES, pickedFromUses } from '../onboarding/UsesStep';
import { PAGE_TITLE, type SettingsPage } from '../settings/pages';
import { AccountPage, PROVIDER_LABEL } from '../settings/AccountPage';
import { NotificationsPage } from '../settings/NotificationsPage';
import { OrganizationPage } from '../settings/OrganizationPage';
import { DisplayPage } from '../settings/DisplayPage';
import { TodayPage, TogetherPage, UsesPage, WatchPage } from '../settings/SmallPages';

// Settings (Steve, Jan 2 2027, the page cleanup: "All three as drawn"): one
// list of rows like the phone's own Settings, each opening its page with the
// same switches and words as before (src/settings/). `page` opens one page
// straight away (the Settings route's param); `onOpen` pushes a page over
// the list, so Back comes back to it.
export function SettingsScreen({
  page,
  onOpen,
  onOpenLocker,
}: {
  page?: SettingsPage;
  onOpen?: (page: SettingsPage) => void;
  onOpenLocker?: () => void;
} = {}) {
  switch (page) {
    case 'account':
      return <AccountPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'uses':
      return <UsesPage />;
    case 'today':
      return <TodayPage />;
    case 'together':
      return <TogetherPage />;
    case 'display':
      return <DisplayPage />;
    case 'watch':
      return <WatchPage />;
    case 'org':
      return <OrganizationPage />;
    default:
      return <SettingsList onOpen={onOpen} onOpenLocker={onOpenLocker} />;
  }
}

interface Row {
  id: SettingsPage | 'look';
  Icon: React.ComponentType<any>;
  detail?: string | null;
}

function SettingsList({ onOpen, onOpenLocker }: { onOpen?: (page: SettingsPage) => void; onOpenLocker?: () => void }) {
  const { user } = useAuth();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { size: textSize } = useTextSize();
  const unit = useDistanceUnit();
  const myUses = useMyUses();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const signedIn = isSupabaseConfigured && !!user;

  // Delete account (H8 in the security review): asks once, then deletes on
  // the server and signs this phone out. Apple requires it in the app, so it
  // stays here as a quiet line under the list.
  const [deletingAccount, setDeletingAccount] = useState(false);
  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete your account?',
      'Your account, progress, friends, Bones and cosmetics will be permanently deleted. Challenges other people are in are handed to one of them. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeletingAccount(true);
            try {
              await deleteMyAccount();
            } catch (e) {
              setDeletingAccount(false);
              Alert.alert('Could not delete your account', e instanceof Error ? e.message : 'Try again later.');
            }
          },
        },
      ],
    );
  };

  const usesLine = myUses
    ? USE_CHOICES.filter((c) => pickedFromUses(myUses).includes(c.id))
        .map((c) => c.name)
        .join(', ') || 'Nothing picked yet'
    : null;
  const sizeName = TEXT_SIZES.find((t) => t.id === textSize)?.name ?? '';

  const rows: Row[] = [
    ...(user
      ? [
          {
            id: 'account' as const,
            Icon: UserCircleIcon,
            detail: `${user.name} · ${PROVIDER_LABEL[user.provider]}`,
          },
        ]
      : []),
    ...(signedIn
      ? [
          {
            id: 'notifications' as const,
            Icon: BellIcon,
            detail: 'Pushes and emails, one place',
          },
        ]
      : []),
    ...(user
      ? [
          {
            id: 'look' as const,
            Icon: PawPrintIcon,
            detail: 'Your avatar: a photo, your hound or an icon',
          },
        ]
      : []),
    ...(isSupabaseConfigured ? [{ id: 'uses' as const, Icon: CheckSquareIcon, detail: usesLine }] : []),
    { id: 'today', Icon: HouseIcon, detail: 'Extras, confetti, sounds' },
    ...(signedIn
      ? [
          {
            id: 'together' as const,
            Icon: UsersThreeIcon,
            detail: 'Sharing walks, read receipts, blocked',
          },
        ]
      : []),
    {
      id: 'display',
      Icon: TextAaIcon,
      detail: `${sizeName} · ${unit === 'km' ? 'Kilometres' : 'Miles'}`,
    },
    ...(Platform.OS === 'ios' ? [{ id: 'watch' as const, Icon: WatchIcon, detail: 'Link with a code' }] : []),
    ...(signedIn
      ? [
          {
            id: 'org' as const,
            Icon: BuildingsIcon,
            detail: user?.organizationId
              ? user.orgRole === 'admin'
                ? 'You’re an admin'
                : 'You’re a member'
              : 'Join a school or company with a code',
          },
        ]
      : []),
  ];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={text.h2} accessibilityRole="header">
        Settings
      </Text>
      <View style={styles.card}>
        {rows.map(({ id, Icon, detail }, i) => {
          const label = id === 'look' ? 'Your look' : PAGE_TITLE[id];
          return (
            <Pressable
              key={id}
              onPress={() => (id === 'look' ? setAvatarOpen(true) : onOpen?.(id))}
              style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={detail ? `${label}. ${detail}` : label}
            >
              <View style={[styles.icon, { backgroundColor: withAlpha(colors.accent, 0.15) }]}>
                <Icon size={18} color={colors.accent} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.label}>{label}</Text>
                {detail ? <Text style={styles.detail}>{detail}</Text> : null}
              </View>
              <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
            </Pressable>
          );
        })}
      </View>

      {signedIn && (
        <Pressable
          onPress={confirmDeleteAccount}
          disabled={deletingAccount}
          style={styles.deleteRow}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={styles.deleteLabel}>{deletingAccount ? 'Deleting…' : 'Delete my account'}</Text>
        </Pressable>
      )}
      <View>
        <Text style={styles.versionNote}>Hound v{APP_VERSION}</Text>
        <Text style={styles.versionNote}>{runningOnLabel()}</Text>
      </View>

      <AvatarSheet visible={avatarOpen} onClose={() => setAvatarOpen(false)} onOpenLocker={onOpenLocker} />
    </ScrollView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 48 },
    card: {
      borderRadius: 16,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 2,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      minHeight: 56,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    icon: {
      width: 32,
      height: 32,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    detail: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    deleteRow: {
      alignSelf: 'center',
      paddingVertical: 6,
      paddingHorizontal: 12,
      marginTop: 4,
    },
    deleteLabel: {
      fontSize: 14,
      color: colors.amber,
      fontFamily: font.heading,
    },
    versionNote: {
      fontSize: 12,
      color: withAlpha(colors.text, 0.4),
      textAlign: 'center',
      marginTop: 4,
    },
  });
}
