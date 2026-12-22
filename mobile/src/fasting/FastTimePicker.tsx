import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useSheetScrollLock } from '../components/sheetScrollLock';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// A time between `min` and `max` (0286): the day, then the time on wheels
// (hour, minute, AM/PM; Steve, Dec 2026: "can edit to Fasts or any Fasting
// specific time, be a picker, instead of 15-min increments"), and quick
// picks. For ending a fast you forgot ("I ate at…", any time back to the
// start) and fixing a fast's times, so it reaches back days, not just the
// 12 hours of "I stopped eating at…". The wheels are plain views dragged in
// JS, so they come by update (no native picker needed); a time outside min..max
// springs back to the nearest it may be.

// 12-hour (with AM/PM) or 24-hour, as the phone shows times.
const TWELVE = /[AaPp]\.?[Mm]/.test(new Date(2026, 0, 1, 13).toLocaleTimeString([], { hour: 'numeric' }));
const ITEM = 40;
const SHOWN = 5;

export function whenText(d: Date, now = new Date()): string {
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / 86400000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`;
}

// "9:33 AM", "9:33 AM yesterday", "9:33 AM Wed": for a button.
export function atText(d: Date, now = new Date()): string {
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / 86400000);
  return days === 0 ? time : days === 1 ? `${time} yesterday` : `${time} ${d.toLocaleDateString([], { weekday: 'short' })}`;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function agoText(d: Date, now: Date): string {
  const min = Math.round((now.getTime() - d.getTime()) / 60000);
  if (min <= 1) return 'Now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} m ago` : `${h} h ago`;
}

export function FastTimePicker({
  value,
  min,
  max,
  onChange,
  picks = [],
}: {
  value: Date;
  min: Date;
  max: Date;
  onChange: (d: Date) => void;
  // Quick picks, e.g. "Now", "At your goal". Ones outside min..max hide.
  picks?: { label: string; at: Date }[];
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const now = new Date();
  const clamp = (t: number) => new Date(Math.max(min.getTime(), Math.min(max.getTime(), t)));
  // The wheels: set the hour (0-23) or minute on the day already picked.
  const setTime = (h24: number, m: number) => {
    const t = new Date(value);
    t.setHours(h24, m, 0, 0);
    onChange(clamp(t.getTime()));
  };
  const h = value.getHours();
  const pm = h >= 12;
  const hours = TWELVE ? Array.from({ length: 12 }, (_, i) => String(i === 0 ? 12 : i)) : Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const hourIdx = TWELVE ? h % 12 : h;

  // The days it can be on, oldest first (at most a week's worth shown).
  const days: Date[] = [];
  for (let d = startOfDay(max); d.getTime() >= startOfDay(min).getTime() && days.length < 8; d = new Date(d.getTime() - 86400000)) {
    days.unshift(new Date(d));
  }
  const onDay = (d: Date) => {
    const t = new Date(d);
    t.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(clamp(t.getTime()));
  };
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  return (
    <View style={{ gap: 10 }}>
      {days.length > 1 && (
        <View style={styles.chips}>
          {days.map((d) => (
            <Chip
              key={d.toDateString()}
              label={sameDay(d, now) ? 'Today' : sameDay(d, new Date(now.getTime() - 86400000)) ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short' })}
              on={sameDay(d, value)}
              onPress={() => onDay(d)}
              styles={styles}
            />
          ))}
        </View>
      )}
      <View style={styles.wheels}>
        <View style={styles.band} pointerEvents="none" />
        <Wheel
          items={hours}
          index={hourIdx}
          onPick={(i) => setTime(TWELVE ? (i % 12) + (pm ? 12 : 0) : i, value.getMinutes())}
          label="Hour"
          styles={styles}
        />
        <Text style={styles.colon}>:</Text>
        <Wheel items={MINUTES} index={value.getMinutes()} onPick={(i) => setTime(h, i)} label="Minute" styles={styles} />
        {TWELVE && <Wheel items={['AM', 'PM']} index={pm ? 1 : 0} onPick={(i) => setTime((h % 12) + (i === 1 ? 12 : 0), value.getMinutes())} label="AM or PM" styles={styles} />}
      </View>
      <Text style={[styles.small, { textAlign: 'center' }]}>{agoText(value, now)}</Text>
      {picks.length > 0 && (
        <View style={styles.chips}>
          {picks
            .filter((p) => p.at.getTime() >= min.getTime() - 60000 && p.at.getTime() <= max.getTime() + 60000)
            .map((p) => (
              <Chip key={p.label} label={p.label} on={Math.abs(p.at.getTime() - value.getTime()) < 60000} onPress={() => onChange(clamp(p.at.getTime()))} styles={styles} />
            ))}
        </View>
      )}
    </View>
  );
}

function Chip({ label, on, onPress, styles }: { label: string; on: boolean; onPress: () => void; styles: ReturnType<typeof makeStyles> }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

// One wheel: a column that snaps to an item, the picked one in the band
// across the middle. It follows `index` when the time changes from outside
// (a day, a quick pick, or springing back inside min..max).
//
// It drags itself (a PanResponder moving the column) rather than being a
// scroll view: on an iPhone the sheet's own scroll view took every drag and
// the wheels never turned (Steve, Dec 2026: "I couldn't move time"). While a
// finger is on it the sheet holds still (`useSheetScrollLock`). A tap on an
// item above or below the band picks it.
function Wheel({ items, index, onPick, label, styles }: { items: string[]; index: number; onPick: (i: number) => void; label: string; styles: ReturnType<typeof makeStyles> }) {
  const hold = useSheetScrollLock();
  const y = useRef(new Animated.Value(-index * ITEM)).current;
  const shown = useRef(index);
  const dragging = useRef(false);
  const from = useRef(0);
  const cb = useRef({ onPick, hold, count: items.length });
  cb.current = { onPick, hold, count: items.length };

  const roll = (i: number) =>
    Animated.spring(y, { toValue: -i * ITEM, useNativeDriver: true, speed: 18, bounciness: 2 }).start();

  // Every render, not only when index changes: a pick that springs back to
  // the item it was already on must still roll the wheel back.
  useEffect(() => {
    if (!dragging.current && shown.current !== index) {
      shown.current = index;
      roll(index);
    }
  });

  const pan = useMemo(() => {
    const lo = () => -(cb.current.count - 1) * ITEM;
    // Past either end it moves a third as far, like a scroll view's bounce.
    const limit = (v: number) => (v > 0 ? v / 3 : v < lo() ? lo() + (v - lo()) / 3 : v);
    const end = (dy: number, vy: number, tapY: number | null) => {
      dragging.current = false;
      cb.current.hold(false);
      let i: number;
      if (tapY != null) {
        // A tap: the item under the finger (the band is the middle row).
        i = shown.current + Math.floor(tapY / ITEM) - (SHOWN - 1) / 2;
      } else {
        // A fling carries on a little, as a wheel does.
        i = Math.round(-(from.current + dy + vy * 140) / ITEM);
      }
      i = Math.max(0, Math.min(cb.current.count - 1, i));
      roll(i);
      if (i !== shown.current) {
        shown.current = i;
        cb.current.onPick(i);
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        dragging.current = true;
        cb.current.hold(true);
        y.stopAnimation();
        from.current = -shown.current * ITEM;
        y.setValue(from.current);
      },
      onPanResponderMove: (_, g) => y.setValue(limit(from.current + g.dy)),
      onPanResponderRelease: (e, g) =>
        end(g.dy, g.vy, Math.abs(g.dy) < 6 && Math.abs(g.dx) < 10 ? e.nativeEvent.locationY : null),
      onPanResponderTerminate: (_, g) => end(g.dy, g.vy, null),
    });
  }, [y]);

  // Stop holding the sheet if the wheel goes away mid-drag.
  useEffect(() => () => {
    if (dragging.current) cb.current.hold(false);
  }, []);

  return (
    <View
      style={styles.wheel}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[index] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const i = e.nativeEvent.actionName === 'increment' ? index + 1 : index - 1;
        if (i >= 0 && i < items.length) onPick(i);
      }}
      {...pan.panHandlers}
    >
      <Animated.View pointerEvents="none" style={{ paddingTop: ((SHOWN - 1) / 2) * ITEM, transform: [{ translateY: y }] }}>
        {items.map((t, i) => (
          <View key={t} style={styles.wheelItem}>
            <Text style={[styles.wheelText, i === index && styles.wheelTextOn]}>{t}</Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    wheels: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: ITEM * SHOWN },
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: ((SHOWN - 1) / 2) * ITEM,
      height: ITEM,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accentActive, 0.12),
    },
    wheel: { width: 72, height: ITEM * SHOWN, overflow: 'hidden' },
    wheelItem: { height: ITEM, alignItems: 'center', justifyContent: 'center' },
    wheelText: { fontSize: 20, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.35) },
    wheelTextOn: { color: colors.text, fontSize: 24 },
    colon: { fontSize: 24, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    // The same chips as the Fasting screen's.
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: withAlpha(colors.accent, 0.22), borderColor: colors.accent },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    chipTextOn: { color: colors.accentActive },
  });
}
