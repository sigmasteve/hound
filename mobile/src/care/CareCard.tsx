import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BathtubIcon, CookingPotIcon, GiftIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { TreatArt } from './TreatArt';
import { CareTab } from './CareTab';
import { bathLine, missingFinds } from './care';
import type { CareState } from './useCare';

// The Kennel's Today tab (Steve, Jan 2027, the page cleanup: "Build it as
// drawn"): bath day, the pantry and the kitchen as one Care card at the top,
// a picture each with how it is and its one button, ringed in orange when
// the hound needs it now. The pantry and the kitchen open a sheet holding
// the same cards they were before (CareTab), so nothing is lost. Below the
// kitchen's level only Bath shows: locked things in the Kennel are hidden,
// not greyed out (kennel/unlocks.ts).

type Sheet = 'kitchen' | 'pantry' | null;

export function CareCard({
  state,
  houndName,
  balance,
  currencyName,
  onShort,
  kitchenOpen,
}: {
  state: CareState;
  houndName: string;
  balance: number;
  currencyName: string;
  onShort(cost: number): void;
  // The kitchen (and so the pantry) is open at this level.
  kitchenOpen: boolean;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const care = state.care;
  if (!state.available || !care) return null;

  const b = care.bath;
  const bathNow = b.canBath;
  const pantry = care.pantry;
  const treatNow = kitchenOpen && pantry.length > 0 && !care.treatedToday;
  const ready = care.recipes.filter((r) => !missingFinds(care, r)).length;
  const firstMissing = care.recipes.map((r) => missingFinds(care, r)).find(Boolean) ?? null;
  const todo = (bathNow ? 1 : 0) + (treatNow ? 1 : 0);
  const allDone = todo === 0 && b.bathed && !b.muddy && (!kitchenOpen || care.treatedToday);

  const bathWord = b.muddy ? 'Muddy' : b.bathed ? '✓ Fresh' : b.canBath ? 'Earned one' : 'Earn one';
  const treatWord = care.treatedToday
    ? pantry.length > 0
      ? `✓ Fed · ${pantry.length} left`
      : '✓ Fed'
    : pantry.length > 0
      ? `${pantry.length} waiting`
      : 'None yet';
  const kitchenWord = ready > 0 ? `${ready} ready` : firstMissing ? 'Needs finds' : 'Bake treats';

  const onBath = () => {
    if (bathNow && !state.busy) void state.bath();
    else Alert.alert('Bath day', bathLine(b, houndName));
  };
  const feedOne = () => {
    if (treatNow && !state.busy) void state.feed(pantry[0].id);
  };

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <View style={styles.header}>
        <Text style={[text.h4, { flex: 1 }]}>Care</Text>
        {todo > 0 ? (
          <Text style={[styles.status, { color: ORANGE }]}>{todo} to do</Text>
        ) : allDone ? (
          <Text style={[styles.status, { color: colors.green }]}>All done ✓</Text>
        ) : null}
      </View>
      <View style={styles.tiles}>
        <Tile
          styles={styles}
          need={bathNow}
          onPress={onBath}
          label={`Bath: ${bathWord}`}
          pic={<BathtubIcon size={30} color={colors.accentActive} weight="fill" />}
          title="Bath"
          word={bathWord}
          wordColor={b.muddy ? '#b07a45' : b.bathed ? colors.green : undefined}
          button={bathNow ? (state.busy ? '…' : 'Give a bath') : null}
          primary
          alone={!kitchenOpen}
        />
        {kitchenOpen && (
          <Tile
            styles={styles}
            need={treatNow}
            onPress={() => setSheet('pantry')}
            onButton={treatNow ? feedOne : () => setSheet('pantry')}
            label={`Treats: ${treatWord}`}
            pic={
              pantry.length > 0 ? (
                <TreatArt id={pantry[0].recipeId} size={36} />
              ) : (
                <GiftIcon size={30} color={colors.accentActive} weight="fill" />
              )
            }
            title="Treats"
            word={treatWord}
            wordColor={care.treatedToday ? colors.green : undefined}
            button={treatNow ? (state.busy ? '…' : 'Feed one') : null}
            primary
          />
        )}
        {kitchenOpen && (
          <Tile
            styles={styles}
            need={false}
            onPress={() => setSheet('kitchen')}
            label={`Kitchen: ${kitchenWord}`}
            pic={<CookingPotIcon size={30} color={colors.accentActive} weight="fill" />}
            title="Kitchen"
            word={kitchenWord}
            button="Bake ›"
          />
        )}
      </View>
      {!kitchenOpen && <Text style={styles.small}>{bathLine(b, houndName)}</Text>}

      {sheet && (
        <Modal transparent animationType="slide" visible onRequestClose={() => setSheet(null)}>
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheet(null)} accessibilityLabel="Close" />
            <View style={styles.sheet}>
              {/* Only a close: the cards inside have their own titles. */}
              <Pressable onPress={() => setSheet(null)} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
                <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
              </Pressable>
              <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 10, paddingBottom: 6 }}>
                {/* The kitchen with the pantry under it, so a treat just made can be fed. */}
                {sheet === 'kitchen' && (
                  <CareTab only="kitchen" state={state} houndName={houndName} balance={balance} currencyName={currencyName} onShort={onShort} />
                )}
                <CareTab only="pantry" state={state} houndName={houndName} balance={balance} currencyName={currencyName} onShort={onShort} />
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </Card>
  );
}

function Tile({
  styles,
  need,
  onPress,
  onButton,
  label,
  pic,
  title,
  word,
  wordColor,
  button,
  primary,
  alone,
}: {
  styles: Styles;
  need: boolean;
  onPress(): void;
  onButton?(): void;
  label: string;
  pic: React.ReactNode;
  title: string;
  word: string;
  wordColor?: string;
  button: string | null;
  primary?: boolean;
  // The only tile (before the kitchen opens): no room kept for a button.
  alone?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.tile, need && styles.tileNeed]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={styles.pic}>{pic}</View>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {/* Two lines, so larger text on a small phone wraps rather than cuts off. */}
      <Text style={[styles.word, wordColor ? { color: wordColor } : null]} numberOfLines={2}>
        {word}
      </Text>
      {button ? (
        <Pressable
          onPress={onButton ?? onPress}
          style={[styles.btn, primary && need ? styles.btnNeed : styles.btnSoft]}
          accessibilityRole="button"
          accessibilityLabel={button}
        >
          <Text style={[styles.btnText, primary && need && styles.btnTextNeed]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {button}
          </Text>
        </Pressable>
      ) : alone ? null : (
        <View style={styles.btnSpace} />
      )}
    </Pressable>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const ORANGE = '#ff8a3d';

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    status: { fontFamily: font.heading, fontSize: 13 },
    tiles: { flexDirection: 'row', gap: 8 },
    tile: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
      paddingTop: 10,
      paddingBottom: 8,
      paddingHorizontal: 6,
      borderRadius: 14,
      backgroundColor: withAlpha(colors.text, 0.05),
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    tileNeed: { borderColor: ORANGE, backgroundColor: withAlpha(ORANGE, 0.08) },
    pic: { height: 38, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: font.heading, fontSize: 13.5, color: colors.text },
    word: { fontSize: 11.5, color: withAlpha(colors.text, 0.6), marginBottom: 4, textAlign: 'center' },
    btn: { alignSelf: 'stretch', borderRadius: 10, paddingVertical: 6, paddingHorizontal: 2, alignItems: 'center', marginTop: 'auto' },
    btnNeed: { backgroundColor: ORANGE },
    btnSoft: { backgroundColor: withAlpha(colors.accent, 0.14) },
    btnText: { fontFamily: font.heading, fontSize: 12.5, color: colors.accentActive },
    btnTextNeed: { color: '#ffffff' },
    btnSpace: { height: 28, marginTop: 'auto' },
    close: { alignSelf: 'flex-end', marginBottom: -8 },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 18,
      paddingBottom: 30,
      gap: 12,
    },
  });
}
