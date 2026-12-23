import React, { useEffect, useMemo, useState } from 'react';
import { HoundMark } from '../../brand/HoundMark';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppleLogoIcon, EnvelopeSimpleIcon, FacebookLogoIcon, GoogleLogoIcon, LinkIcon, UsersThreeIcon, XIcon } from 'phosphor-react-native';
import * as Clipboard from 'expo-clipboard';
import { Button } from '../../components/Button';
import { useTheme } from '../../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import type { AuthProviderId } from '../../auth/types';
import { getPendingTeam, onPendingTeam, rivalryHex, type PendingTeam } from '../../rivalries/rivalriesApi';
import { dropInvite, getPendingInvite, keepInvite, onPendingInvite, type PendingInvite } from '../../invites/pendingInvite';

type Busy = Exclude<AuthProviderId, 'email'> | null;

// Off again (Nov 2026): the Meta app is published, but Facebook Login
// still says "Feature Unavailable" to anyone without a role on it until
// Meta grants Advanced Access for public_profile and email. Set back to
// true once someone with no role on the Meta app can log in.
const FACEBOOK_LOGIN_ON = false;

export function WelcomeScreen({
  onContinueWithEmail,
  onCreateAccount,
  onTeamCode,
}: {
  onContinueWithEmail: () => void;
  onCreateAccount: () => void;
  // Rivalries (0411): "Got a team code?" (Code1 of the canvas).
  onTeamCode?: () => void;
}) {
  const { signInWithApple, signInWithGoogle, signInWithFacebook } = useAuth();
  const { colors, text } = useTheme();
  // Android draws under the system navigation bar (edge-to-edge), so the
  // bottom of the screen needs its height as padding.
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  // A team code entered before signing in: it's used as soon as they're in.
  const [team, setTeam] = useState<PendingTeam>(getPendingTeam());
  useEffect(() => onPendingTeam(setTeam), []);
  // An invite pasted here, or a friend's, challenge's or club's link tapped
  // signed out (0484): used the moment they're in.
  const [invite, setInvite] = useState<PendingInvite | null>(getPendingInvite());
  useEffect(() => onPendingInvite(setInvite), []);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const takePaste = async (text: string | null | undefined) => {
    setPasteNote(null);
    setPasting(true);
    try {
      const r = await keepInvite(text ?? '', 'paste');
      if (r === 'none') setPasteNote('That isn’t a Hound invite. Copy the link from your invite, then tap Paste.');
      if (r === 'dead') setPasteNote('That invite doesn’t work any more. Ask whoever sent it for a new one.');
    } finally {
      setPasting(false);
    }
  };
  // iPhone (iOS 16+): Apple's own Paste button, which reads the clipboard
  // with no "Allow Paste" question. Elsewhere our button reads it.
  const nativePaste = Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable;

  const runProvider = async (provider: Busy, action: () => Promise<void>) => {
    setError(null);
    setBusy(provider);
    try {
      await action();
      // On success the app swaps navigators (see RootNavigator) — nothing
      // else to do here.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: 24 + insets.bottom }]}>
      <View style={styles.hero}>
        <View style={styles.badge}>
          <HoundMark size={34} />
        </View>
        <Text style={[text.h2, styles.title]}>Hound</Text>
        <Text style={styles.subtitle}>Fitness with Friends</Text>
        <Text style={styles.tagline}>Turn your step count into a friendly chase.</Text>
      </View>

      {team ? (
        <View style={[styles.team, { borderColor: rivalryHex(team.color) }]}>
          <View style={[styles.teamDot, { backgroundColor: rivalryHex(team.color) }]} />
          <Text style={styles.teamText}>
            Sign in to join <Text style={{ fontFamily: font.headingSemibold }}>{team.side}</Text> for {team.rivalry}
          </Text>
        </View>
      ) : invite ? (
        <View style={styles.invite}>
          <LinkIcon size={18} color={colors.accent} weight="bold" />
          <Text style={styles.teamText}>
            {invite.kind === 'friend' ? (
              <>
                <Text style={{ fontFamily: font.headingSemibold }}>{invite.name ?? 'A friend'}</Text> invited you. Sign in to be friends.
              </>
            ) : (
              <>
                Sign in to join <Text style={{ fontFamily: font.headingSemibold }}>{invite.name ?? (invite.kind === 'club' ? 'the club' : 'the challenge')}</Text>
              </>
            )}
          </Text>
          <Pressable onPress={() => void dropInvite()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Not my invite">
            <XIcon size={16} color={withAlpha(colors.text, 0.5)} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.providers}>
        {/* iPhone only: Apple requires it there whenever Google or
            Facebook is offered (App Store guideline 4.8). Signs in through
            Supabase's Apple provider (signInWithWebOAuth). */}
        {Platform.OS === 'ios' && (
          <ProviderButton
            label="Continue with Apple"
            icon={<AppleLogoIcon size={18} color={colors.text} weight="fill" />}
            busy={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => runProvider('apple', signInWithApple)}
            textColor={colors.text}
          />
        )}
        <ProviderButton
          label="Continue with Google"
          icon={<GoogleLogoIcon size={18} color={colors.text} weight="bold" />}
          busy={busy === 'google'}
          disabled={busy !== null}
          onPress={() => runProvider('google', signInWithGoogle)}
          textColor={colors.text}
        />
        {FACEBOOK_LOGIN_ON && (
          <ProviderButton
            label="Continue with Facebook"
            icon={<FacebookLogoIcon size={18} color={colors.text} weight="fill" />}
            busy={busy === 'facebook'}
            disabled={busy !== null}
            onPress={() => runProvider('facebook', signInWithFacebook)}
            textColor={colors.text}
          />
        )}
      </View>

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerLabel}>or</Text>
        <View style={styles.dividerLine} />
      </View>

      <Button
        label="Continue with email"
        variant="secondary"
        block
        icon={<EnvelopeSimpleIcon size={17} color={colors.text} />}
        disabled={busy !== null}
        onPress={onContinueWithEmail}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      {!team && !invite ? (
        <View style={styles.codeCard}>
          <LinkIcon size={20} color={colors.accent} weight="bold" />
          <View style={{ flex: 1 }}>
            <Text style={styles.codeTitle}>Got an invite?</Text>
            <Text style={styles.codeLine}>{pasteNote ?? 'Copied a friend’s or a game’s link? Paste it here.'}</Text>
          </View>
          {nativePaste ? (
            <Clipboard.ClipboardPasteButton
              acceptedContentTypes={['plain-text']}
              displayMode="labelOnly"
              cornerStyle="capsule"
              backgroundColor={colors.accent}
              foregroundColor={colors.bg}
              style={styles.pasteNative}
              onPress={(d) => void takePaste(d.type === 'text' ? d.text : null)}
            />
          ) : (
            <Button
              label={pasting ? '…' : 'Paste'}
              small
              disabled={pasting}
              onPress={() => {
                Clipboard.getStringAsync()
                  .then(takePaste)
                  .catch(() => setPasteNote('Couldn’t read what you copied. Try again.'));
              }}
            />
          )}
        </View>
      ) : null}

      {onTeamCode && !team && !invite ? (
        <Pressable onPress={onTeamCode} style={styles.codeCard} accessibilityRole="button" accessibilityLabel="Got a team code?">
          <UsersThreeIcon size={20} color={colors.accent} weight="bold" />
          <View style={{ flex: 1 }}>
            <Text style={styles.codeTitle}>Got a team code?</Text>
            <Text style={styles.codeLine}>Your school, club, church or work is on Hound.</Text>
          </View>
          <Text style={styles.codeGo}>›</Text>
        </Pressable>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.footerText}>New to Hound? </Text>
        <Button label="Create account" variant="ghost" small onPress={onCreateAccount} disabled={busy !== null} />
      </View>
    </View>
  );
}

function ProviderButton({
  label,
  icon,
  busy,
  disabled,
  onPress,
  textColor,
}: {
  label: string;
  icon: React.ReactNode;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
  textColor: string;
}) {
  return (
    <Button
      label={busy ? 'Connecting…' : label}
      variant="secondary"
      block
      icon={busy ? <ActivityIndicator size="small" color={textColor} /> : icon}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 72, gap: 20 },
    hero: { alignItems: 'center', gap: 10, marginBottom: 8 },
    badge: {
      width: 56,
      height: 56,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    title: { fontSize: 30 },
    // The App Store name's second half, under the wordmark.
    subtitle: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.accentActive, textAlign: 'center', marginTop: -4 },
    tagline: { fontSize: 14.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    providers: { gap: 10 },
    dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.divider },
    dividerLabel: { fontSize: 12, color: withAlpha(colors.text, 0.5) },
    error: { fontSize: 12.5, color: colors.amber, textAlign: 'center' },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 'auto', paddingTop: 12 },
    team: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: 14, padding: 12 },
    teamDot: { width: 12, height: 12, borderRadius: 6 },
    teamText: { flex: 1, fontSize: 14, color: colors.text, fontFamily: font.body },
    codeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.5),
      padding: 14,
      backgroundColor: withAlpha(colors.accent, 0.06),
    },
    invite: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: colors.accent, borderRadius: 14, padding: 12 },
    pasteNative: { width: 84, height: 34 },
    codeTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    codeLine: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    codeGo: { fontSize: 20, color: colors.accent },
    footerText: { fontSize: 13, color: withAlpha(colors.text, 0.6), fontFamily: font.body },
  });
}
