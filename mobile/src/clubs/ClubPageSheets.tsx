import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CaretRightIcon, PlusCircleIcon, ShareNetworkIcon, SquaresFourIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { codeLink } from '../challenges/communityApi';
import { formatClubCode } from './ClubJoinCard';
import { ClubInviteFriends } from './ClubInviteFriends';
import type { ClubMember } from './clubsApi';

// The sheets a club's page opens (Jan 2027, the page cleanup's club mock):
// + Add a game, Invite, and everyone in the club. What used to grow the page
// in place now opens over it.

export function ClubSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={withAlpha(colors.text, 0.55)} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Choice({ icon, title, line, onPress }: { icon: React.ReactNode; title: string; line: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.choice, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={title}>
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.line}>{line}</Text>
      </View>
      <CaretRightIcon size={16} color={withAlpha(colors.text, 0.45)} />
    </Pressable>
  );
}

// + Add a game: it was Post a challenge and Start a game for the club.
export function AddGameSheet({
  onStartGame,
  onPostChallenge,
  onClose,
}: {
  onStartGame?: () => void;
  onPostChallenge: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <ClubSheet title="Add a game" onClose={onClose}>
      {onStartGame && (
        <Choice
          icon={<PlusCircleIcon size={26} color="#f08a24" weight="fill" />}
          title="Start a game for the club"
          line="The club’s games or any game. Everyone in the club gets a push."
          onPress={go(onStartGame)}
        />
      )}
      <Choice
        icon={<SquaresFourIcon size={26} color={colors.accentActive} weight="fill" />}
        title="Set up a challenge"
        line="New challenge with its own rules, posted to the club."
        onPress={go(onPostChallenge)}
      />
      <Text style={styles.line}>Made one already? Open it and tap Share with your clubs.</Text>
    </ClubSheet>
  );
}

// Invite: the code, its QR and your friends (it grew the page before).
export function InviteSheet({ clubId, clubName, code, onClose }: { clubId: string; clubName: string; code: string | null; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const share = () => {
    if (!code) return;
    Share.share({
      message: `Join ${clubName} on Hound: ${codeLink(code)} (or enter club code ${formatClubCode(code)} on Together → Clubs)`,
    }).catch(() => {});
  };
  return (
    <ClubSheet title={`Invite to ${clubName}`} onClose={onClose}>
      {code && (
        <View style={styles.invite}>
          <View style={styles.qr}>
            <QRCode value={codeLink(code)} size={96} color="#161826" backgroundColor="#ffffff" quietZone={0} />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.kicker}>CLUB CODE</Text>
            <Text style={styles.code}>{formatClubCode(code)}</Text>
            <Text style={styles.line}>Scan it, or enter it on the Clubs tab.</Text>
            <Button label="Share the link" variant="secondary" small icon={<ShareNetworkIcon size={15} color={colors.text} />} onPress={share} />
          </View>
        </View>
      )}
      <ClubInviteFriends clubId={clubId} clubName={clubName} />
    </ClubSheet>
  );
}

// Everyone in the club; organizers tap someone to change or remove them.
export function MembersSheet({
  count,
  members,
  organizer,
  onTap,
  onClose,
}: {
  count: number;
  members: ClubMember[];
  organizer: boolean;
  onTap: (m: ClubMember) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <ClubSheet title={`${count} ${count === 1 ? 'member' : 'members'}`} onClose={onClose}>
      {organizer && <Text style={styles.line}>Tap someone to make them an organizer or remove them.</Text>}
      {members.map((m) => (
        <Pressable
          key={m.userId}
          onPress={() => onTap(m)}
          disabled={!organizer || m.me || m.role === 'owner'}
          style={styles.person}
          accessibilityRole={organizer ? 'button' : undefined}
          accessibilityLabel={m.name}
        >
          <Avatar initials={m.initials} tint={m.me ? TINT_A : TINT_N} size={34} fontSize={11} frameId={m.frameId} backgroundId={m.backgroundId} iconId={m.iconId} />
          <Text style={[styles.choiceTitle, { flex: 1 }]} numberOfLines={1}>
            {m.me ? 'You' : m.name}
          </Text>
          {m.role !== 'member' && <Text style={styles.role}>{m.role === 'owner' ? 'Owner' : 'Organizer'}</Text>}
        </Pressable>
      ))}
    </ClubSheet>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 20,
      paddingBottom: 36,
      maxHeight: '88%',
      gap: 12,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { flex: 1, fontFamily: font.heading, fontSize: 18, color: colors.text },
    choice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.divider },
    choiceTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    line: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    invite: { flexDirection: 'row', gap: 14, alignItems: 'center' },
    qr: { padding: 8, borderRadius: 12, backgroundColor: '#ffffff' },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55) },
    code: { fontFamily: font.heading, fontSize: 22, letterSpacing: 2, color: colors.text },
    person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
    role: { fontSize: 11, fontFamily: font.headingSemibold, color: colors.accentActive },
  });
}
