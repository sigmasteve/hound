import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { font } from '../theme/tokens';
import { backgroundById, frameById, iconStyleById } from '../cosmetics/catalog';
import { DEFAULT_AVATAR_ICON, ICON_COMPONENTS } from '../cosmetics/avatarIcons';
import { rankForLevel } from '../challenges/ranks';
import { useTheme } from '../theme/ThemeContext';
import { HoundArt } from '../kennel/HoundArt';
import { parseHoundAvatar } from '../kennel/houndAvatar';
import { photoTokenFromIcon } from '../dogPhotos/dogPhotos';
import { useDogPhotos } from '../dogPhotos/DogPhotoContext';

let gradientIdCounter = 0;

export function Avatar({
  initials,
  tint,
  size = 34,
  fontSize = 12,
  frameId,
  backgroundId,
  iconId,
  level,
}: {
  initials: string;
  tint: string;
  size?: number;
  fontSize?: number;
  // Both optional and undefined at almost every call site — that's
  // exactly today's plain look (initials on a flat tint circle), no
  // visual change at all. Only a caller that actually looked up someone's
  // equipped cosmetics (src/cosmetics/catalog.ts, profiles.equipped_*)
  // passes these; a null (no id, or an id this build doesn't know) reads
  // the same as omitted rather than crashing.
  frameId?: string | null;
  backgroundId?: string | null;
  // Same optional/null-safe shape as frameId/backgroundId above — when
  // set to a real icon id, replaces the initials text with that icon's
  // glyph (see cosmetics/avatarIcons.ts). Frame/background still layer
  // around it exactly as they would around initials.
  iconId?: string | null;
  // Their level (ranks.ts): a small badge in the rank's color at the
  // bottom right. Omitted, null, or on an avatar too small to read it,
  // there's no badge.
  level?: number | null;
}) {
  const frame = frameById(frameId);
  const background = backgroundById(backgroundId);
  // Their Kennel hound (houndAvatar.ts), drawn in place of an icon.
  const hound = parseHoundAvatar(iconId);
  // Their dog's photo (0191), when this phone may show it (yours and
  // your friends'); otherwise the hound.
  const { urlFor } = useDogPhotos();
  const photoUrl = urlFor(photoTokenFromIcon(iconId));
  const iconStyle = iconStyleById(iconId);
  const IconGlyph = iconStyle ? (ICON_COMPONENTS[iconStyle.icon] ?? DEFAULT_AVATAR_ICON) : null;
  // Stable for this component instance, not regenerated every render —
  // two Avatars on screen at once still need distinct ids, since SVG
  // gradient ids live in one shared namespace, not scoped per <Svg>.
  const gradientId = React.useRef(`avatar-grad-${(gradientIdCounter += 1)}`).current;

  const circle = (
    <View
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          backgroundColor: background ? undefined : tint,
        },
      ]}
    >
      {background && (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={background.gradientFrom} />
              <Stop offset="100%" stopColor={background.gradientTo} />
            </LinearGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${gradientId})`} />
        </Svg>
      )}
      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      ) : hound ? (
        <View>
          {/* The grown-up head's shape (rank alpha) but never a moon form:
              an avatar doesn't know its owner's rank, and moon forms
              (0264) took "no moon" to mean the rank's, so every avatar
              had glowing eyes, a ruff and the crescent (Dec 2026). */}
          <HoundArt
            rank="alpha"
            moon={null}
            mood="happy"
            variant="avatar"
            coatId={hound.coatId}
            ears={hound.ears}
            tail={hound.tail}
            markings={hound.markings}
            breedId={hound.breedId}
            neckId={hound.neckId}
            headId={hound.headId}
            faceId={hound.faceId}
            size={size}
          />
        </View>
      ) : IconGlyph ? (
        // Sized relative to the circle, not fontSize — an icon glyph and
        // a line of initials text don't scale the same way, and every
        // existing call site's fontSize was tuned for text, not a glyph.
        //
        // Wrapped in a View so it stacks above the gradient on web too:
        // there an absolutely positioned sibling (the Svg above) paints
        // over a bare, non-positioned svg regardless of order, while every
        // RN-web View is position: relative. A no-op on native.
        <View>
          <IconGlyph size={size * 0.6} color="#fff" weight="fill" />
        </View>
      ) : (
        <Text style={[styles.label, { fontSize }]}>{initials}</Text>
      )}
    </View>
  );

  const badge = level != null && size >= MIN_BADGE_AVATAR ? <LevelBadge level={level} avatarSize={size} /> : null;

  if (!frame) {
    return badge ? (
      <View>
        {circle}
        {badge}
      </View>
    ) : (
      circle
    );
  }

  // A frame grows the rendered footprint slightly beyond `size` — opt-in
  // only (see frameId's own comment above), so this never shifts layout
  // at a call site that doesn't equip one.
  const ringWidth = Math.max(2, Math.round(size * 0.08));
  const outerSize = size + ringWidth * 2;
  return (
    <View
      style={{
        width: outerSize,
        height: outerSize,
        borderRadius: outerSize / 2,
        borderWidth: ringWidth,
        borderColor: frame.ringColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {circle}
      {badge}
    </View>
  );
}

// Smaller avatars (the goal trail, tight lists) don't get a badge.
const MIN_BADGE_AVATAR = 28;

function LevelBadge({ level, avatarSize }: { level: number; avatarSize: number }) {
  const { colors } = useTheme();
  const rank = rankForLevel(level);
  const size = Math.round(Math.min(22, Math.max(15, avatarSize * 0.4)));
  return (
    <View
      style={[
        styles.badge,
        {
          minWidth: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: rank.color,
          borderColor: colors.surface,
          right: -size * 0.3,
          bottom: -size * 0.25,
        },
      ]}
      accessibilityLabel={`Level ${level}, ${rank.name}`}
    >
      <Text style={[styles.badgeText, { fontSize: size * 0.55 }]}>{level}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: font.headingSemibold, color: '#fff' },
  badge: {
    position: 'absolute',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: font.heading, color: '#fff' },
});
