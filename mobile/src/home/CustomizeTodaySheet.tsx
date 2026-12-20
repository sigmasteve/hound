import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { SheetLink } from './TodayTiles';
import { SegmentedControl } from '../components/SegmentedControl';
import { TODAY_EXTRAS, moveSection, setTodayExtra, useSectionOrder, useTodayExtras, type TodayExtra } from './todayExtras';
import { SectionLabel } from './sections';
import { CaretDownIcon } from 'phosphor-react-native';
import type { CollapsibleSection } from './sectionOpen';
import { setGoalsTileStyle, useGoalsTileStyle, type GoalsTileStyle } from './todayPrefs';
import { useWater } from '../water/WaterContext';
import { getHolidayOffers, setHolidayOptIn, type HolidayOffer } from '../holiday/holidayApi';
import { HOLIDAY_THEMES } from '../holiday/holidays';
import { reloadHolidayTheme } from '../holiday/HolidayContext';
import { localDayKey } from '../water/water';
import { audienceText } from '../regional/countries';
import { useAuth } from '../auth/AuthContext';
import { HAS_3D } from '../health/nativeBuild';
import { setTodayView, setYardLook, useTodayView, type TodayView, type YardLook } from '../yard3d/todayView';

// Customize Today (0278): the extras Today can show, each off until it's
// turned on, saved for the account. The three parts of Your day follow
// what you use Hound for (Settings, the welcome wizard's checkboxes).
// Dark or light is first (Steve, Dec 2026: moved here from Settings,
// where people didn't find it); it's kept on the phone, as before.
export function CustomizeTodaySheet({ onOpenUses }: { onOpenUses: () => void }) {
  const { colors, mode, setMode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const extras = useTodayExtras();
  const [saving, setSaving] = useState<TodayExtra | null>(null);
  const tileStyle = useGoalsTileStyle();
  const water = useWater();
  const { user } = useAuth();
  const view = useTodayView(user?.id);
  const [viewSaving, setViewSaving] = useState(false);

  const flip = (id: TodayExtra, on: boolean) => {
    setSaving(id);
    setTodayExtra(id, on)
      .catch((e) => Alert.alert('Customize Today', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setSaving(null));
  };

  return (
    <View style={{ gap: 12 }}>
      {/* Today's view (0441): Classic or your hound's yard. First, so the yard
          is easy to leave (Steve: "a switch at the top of Customize Today to
          go back to the original view"). Shown on a 3D build once Admin opens
          it, or to admins and test accounts before. */}
      {HAS_3D && (view.canPick || view.view === 'yard') ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Today’s view</Text>
          <SegmentedControl<TodayView>
            options={[
              { value: 'yard', label: 'Your hound’s yard' },
              { value: 'classic', label: 'Classic' },
            ]}
            value={view.view}
            onChange={(v) => {
              if (viewSaving || v === view.view) return;
              setViewSaving(true);
              setTodayView(v)
                .catch((e) => Alert.alert('Today’s view', e instanceof Error ? e.message : 'Couldn’t save that.'))
                .finally(() => setViewSaving(false));
            }}
          />
          <Text style={styles.detail}>
            {view.view === 'yard' ? 'Everything on one screen: tap a thing in the yard to open it.' : 'Your day and the sections under it, as before.'}
          </Text>
          {/* The yard in 3D or 2D (0447; Steve's daughter: "I like the 2D a lot
              and would want to have that version as my main view"). The same
              as the chip in the yard. */}
          {view.view === 'yard' ? (
            <>
              <SegmentedControl<YardLook>
                options={[
                  { value: '3d', label: '3D' },
                  { value: '2d', label: '2D' },
                ]}
                value={view.look}
                onChange={(v) => {
                  if (v !== view.look) setYardLook(v).catch(() => {});
                }}
              />
              <Text style={styles.detail}>{view.look === '2d' ? 'Drawn flat, in the Kennel’s style.' : 'Your hound’s yard in 3D.'}</Text>
            </>
          ) : null}
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>Look</Text>
        <SegmentedControl<'dark' | 'light'>
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
          value={mode === 'light' ? 'light' : 'dark'}
          onChange={setMode}
        />
        <Text style={styles.detail}>For all of Hound, on this phone.</Text>
      </View>
      {/* Water on Your day (0318): the slim row, or the big panel with the
          glass that early testers liked. */}
      {water.goal ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Water on Your day</Text>
          <SegmentedControl<'slim' | 'big'>
            options={[
              { value: 'slim', label: 'Slim row' },
              { value: 'big', label: 'Big panel' },
            ]}
            value={extras.water_big ? 'big' : 'slim'}
            onChange={(v) => flip('water_big', v === 'big')}
          />
          <Text style={styles.detail}>{extras.water_big ? 'The glass, the drops and a big +.' : 'A bar like Breathless minutes, with a small +.'}</Text>
        </View>
      ) : null}
      <SectionOrderCard yard={HAS_3D && view.view === 'yard'} />
      <Text style={styles.lead}>Today shows the basics. Turn on any extras you’d like to see too.</Text>
      <View style={styles.card}>
        {TODAY_EXTRAS.map((x, i) => (
          <React.Fragment key={x.id}>
          <Pressable
            onPress={() => flip(x.id, !extras[x.id])}
            disabled={saving === x.id}
            style={[styles.row, i > 0 && styles.rowLine]}
            accessibilityRole="switch"
            accessibilityState={{ checked: extras[x.id] }}
            accessibilityLabel={`${x.label}. ${x.detail}`}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.label}>{x.label}</Text>
              <Text style={styles.detail}>{x.detail}</Text>
            </View>
            <Switch
              value={extras[x.id]}
              onValueChange={(v) => flip(x.id, v)}
              disabled={saving === x.id}
              trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </Pressable>
          {/* Other countries' holidays that anyone can add (0351). */}
          {x.id === 'holiday' && extras.holiday && <HolidayOffers />}
          {/* The Goals card's look (0287), once it's on. */}
          {x.id === 'goals_card' && extras.goals_card && tileStyle && (
            <View style={{ paddingBottom: 12, gap: 6 }}>
              <SegmentedControl<GoalsTileStyle>
                options={[
                  { value: 'rings', label: 'Rings' },
                  { value: 'trails', label: 'Hound trails' },
                ]}
                value={tileStyle}
                onChange={setGoalsTileStyle}
              />
            </View>
          )}
          </React.Fragment>
        ))}
      </View>
      <Text style={styles.detail}>Fasting and Move show in Your day when you use them.</Text>
      <SheetLink label="What you use Hound for" onPress={onOpenUses} />
    </View>
  );
}

// Holidays on now in other countries that you can add to your Today
// ("🪔 Diwali, for India"), when Admin opened them to anyone (0351).
function HolidayOffers() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [offers, setOffers] = useState<HolidayOffer[]>([]);
  useEffect(() => {
    getHolidayOffers(localDayKey())
      .then(setOffers)
      .catch(() => {});
  }, []);
  if (!offers.length) return null;
  const flip = (o: HolidayOffer, on: boolean) => {
    setOffers((cur) => cur.map((x) => (x.id === o.id ? { ...x, on } : x)));
    setHolidayOptIn(o.id, on)
      .then(reloadHolidayTheme)
      .catch((e) => {
        setOffers((cur) => cur.map((x) => (x.id === o.id ? { ...x, on: !on } : x)));
        Alert.alert('Holiday decorations', e instanceof Error ? e.message : 'Couldn’t save that.');
      });
  };
  return (
    <View style={{ paddingBottom: 12, gap: 8 }}>
      {offers.map((o) => (
        <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.label}>
              {HOLIDAY_THEMES[o.theme]?.emoji} {HOLIDAY_THEMES[o.theme]?.name ?? 'A holiday'} too
            </Text>
            <Text style={styles.detail}>For {audienceText(o.audience)}; add it to your Today.</Text>
          </View>
          <Switch value={o.on} onValueChange={(v) => flip(o, v)} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
        </View>
      ))}
    </View>
  );
}

// Order on Today (0400): Your day stays first; the arrows move the other
// three sections up or down, for the account.
const SECTION_NAME: Record<CollapsibleSection, { text: string; detail: string }> = {
  hound: { text: 'Your hound', detail: 'The Kennel, Fetch Trail, Bone Pile' },
  move: { text: 'Move board', detail: 'Your place today' },
  games: { text: 'Your games', detail: 'Your turns and challenges' },
};
function SectionOrderCard({ yard }: { yard: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const order = useSectionOrder();
  const extras = useTodayExtras();
  const [saving, setSaving] = useState(false);
  // Keep them open (0424): off, every section starts closed each morning.
  const flipKeep = (on: boolean) => {
    setSaving(true);
    setTodayExtra('keep_open', on)
      .catch((e) => Alert.alert('Customize Today', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setSaving(false));
  };
  const move = (k: CollapsibleSection, by: -1 | 1) =>
    moveSection(k, by).catch((e) => Alert.alert('Customize Today', e instanceof Error ? e.message : 'Couldn’t save that.'));
  const arrow = (k: CollapsibleSection, by: -1 | 1, on: boolean) => (
    <Pressable
      onPress={() => move(k, by)}
      disabled={!on}
      hitSlop={4}
      style={[styles.arrow, !on && { opacity: 0.3 }]}
      accessibilityRole="button"
      accessibilityLabel={`Move ${SECTION_NAME[k].text} ${by < 0 ? 'up' : 'down'}`}
    >
      <CaretDownIcon size={16} color={colors.text} weight="bold" style={by < 0 ? { transform: [{ rotate: '180deg' }] } : undefined} />
    </Pressable>
  );
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Order on Today</Text>
      {/* The yard has no order (Steve's staging review, Dec 2026: the arrows
          did nothing in the yard and didn't say so). */}
      {yard ? <Text style={styles.detail}>For Classic. The yard shows everything at once.</Text> : null}
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <SectionLabel kind="day" text="Your day" />
          </View>
          <Text style={styles.detail}>Always first</Text>
        </View>
        {order.map((k, i) => (
          <View key={k} style={[styles.row, styles.rowLine]}>
            <View style={{ flex: 1, gap: 3 }}>
              <SectionLabel kind={k} text={SECTION_NAME[k].text} />
              <Text style={[styles.detail, { paddingLeft: 27 }]}>{SECTION_NAME[k].detail}</Text>
            </View>
            {arrow(k, -1, i > 0)}
            {arrow(k, 1, i < order.length - 1)}
          </View>
        ))}
        <Pressable
          onPress={() => flipKeep(!extras.keep_open)}
          disabled={saving}
          style={[styles.row, styles.rowLine]}
          accessibilityRole="switch"
          accessibilityState={{ checked: extras.keep_open }}
          accessibilityLabel="Keep them open. A section you open stays open."
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.label}>Keep them open</Text>
            <Text style={styles.detail}>
              {extras.keep_open ? 'A section you open stays open.' : 'Off: every section starts closed each morning.'}
            </Text>
          </View>
          <Switch
            value={extras.keep_open}
            onValueChange={flipKeep}
            disabled={saving}
            trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
          />
        </Pressable>
      </View>
      <Text style={styles.detail}>Tap a section’s label on Today to open or close it.</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    lead: { fontSize: 14, lineHeight: 20, color: withAlpha(colors.text, 0.75) },
    card: { borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    label: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    detail: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    arrow: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
  });
}
