import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  areaLabel,
  clockText,
  getTimeInAppOverview,
  isTab,
  minutesText,
  type AreaTime,
  type TimeInAppOverview,
} from '../usage/timeInAppApi';

// Admin → Overview → Status → Time in Hound (0310): how long people spend
// in Hound on a day they open it, how long a visit lasts, where the time
// goes (each tab, and the screens opened over them), who spent the most
// this week, and new members' first week against everyone else.
export function TimeInAppAdminCard({ onChanged }: { onChanged?: (o: TimeInAppOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<TimeInAppOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getTimeInAppOverview()
        .then((d) => {
          setData(d);
          if (d) onChanged?.(d);
        })
        .catch(() => setData(null));
    }, [onChanged]),
  );

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 14 }} elevated={false}>
      <Text style={text.h4}>Time in Hound</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0310_time_in_app.sql to see these numbers.</Text>
      ) : data.peopleEver === 0 ? (
        <Text style={styles.note}>Nothing yet: visits are counted from the app update that brings this in, and sent the next time someone opens Hound.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('a day, on days they open it', minutesText(data.avgDaySecs7d))}
            {stat('a typical visit (median)', clockText(data.medianVisitSecs7d))}
            {stat('visits a day', String(data.visitsPerDay7d))}
          </View>
          <Text style={styles.note}>
            Last 7 days, {data.people7d} {data.people7d === 1 ? 'person' : 'people'}. Average visit {clockText(data.avgVisitSecs7d)}. New members in their first
            week: {minutesText(data.newAvgDaySecs7d)} a day; everyone else {minutesText(data.restAvgDaySecs7d)}.
          </Text>

          <DailyBars daily={data.daily} styles={styles} colors={colors} />

          <Areas title="Where the time goes (7 days)" areas={data.areas7d} styles={styles} colors={colors} />

          {data.top7d.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={styles.section}>MOST TIME THIS WEEK</Text>
              {data.top7d.map((t, i) => (
                <View key={t.id} style={styles.topRow}>
                  <Text style={styles.rank}>{i + 1}</Text>
                  <Text style={styles.topName} numberOfLines={1}>
                    {t.name}
                  </Text>
                  <Text style={styles.topValue}>
                    {minutesText(t.secs)} · {t.days} {t.days === 1 ? 'day' : 'days'}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.note}>Counted from Hound coming to the front until it goes to the background. Under 3 s left out, over 30 min capped. {data.peopleEver} people so far.</Text>
        </>
      )}
    </Card>
  );
}

function DailyBars({ daily, styles, colors }: { daily: TimeInAppOverview['daily']; styles: ReturnType<typeof makeStyles>; colors: Palette }) {
  const max = Math.max(60, ...daily.map((d) => d.avgSecs));
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.section}>MINUTES A DAY PER PERSON, 14 DAYS</Text>
      <View style={styles.bars}>
        {daily.map((d) => (
          <View key={d.day} style={styles.barCol} accessibilityLabel={`${d.day}: ${minutesText(d.avgSecs)} each, ${d.people} people`}>
            <View style={[styles.bar, { height: `${Math.max(2, (d.avgSecs / max) * 100)}%`, backgroundColor: d.people ? colors.accent : withAlpha(colors.text, 0.1) }]} />
          </View>
        ))}
      </View>
      <View style={styles.barFoot}>
        <Text style={styles.note}>{daily[0]?.day.slice(5)}</Text>
        <Text style={styles.note}>top {minutesText(max)}</Text>
        <Text style={styles.note}>today</Text>
      </View>
    </View>
  );
}

export function Areas({ title, areas, styles, colors }: { title: string; areas: AreaTime[]; styles: ReturnType<typeof makeStyles>; colors: Palette }) {
  const total = areas.reduce((s, a) => s + a.secs, 0);
  if (total === 0) return null;
  const tabs = areas.filter((a) => isTab(a.area));
  const screens = areas.filter((a) => !isTab(a.area)).slice(0, 8);
  const row = (a: AreaTime, tab: boolean) => (
    <View key={a.area} style={{ gap: 3 }}>
      <View style={styles.topRow}>
        <Text style={[styles.topName, tab && { fontFamily: font.headingSemibold }]} numberOfLines={1}>
          {areaLabel(a.area)}
        </Text>
        <Text style={styles.topValue}>
          {Math.round((a.secs / total) * 100)}% · {minutesText(a.secs)}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(a.secs / total) * 100}%`, backgroundColor: tab ? colors.accent : withAlpha(colors.accent, 0.5) }]} />
      </View>
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.section}>{title.toUpperCase()}</Text>
      {tabs.map((a) => row(a, true))}
      {screens.length > 0 && <Text style={styles.note}>Screens opened from them:</Text>}
      {screens.map((a) => row(a, false))}
    </View>
  );
}

export function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.62) },
    section: { fontSize: 11.5, letterSpacing: 0.6, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 80 },
    barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    bar: { borderRadius: 3, minHeight: 2 },
    barFoot: { flexDirection: 'row', justifyContent: 'space-between' },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rank: { width: 16, fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    topName: { flex: 1, fontSize: 13.5, color: colors.text },
    topValue: { fontSize: 12.5, color: withAlpha(colors.text, 0.7), fontVariant: ['tabular-nums'] },
    track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.08) },
    fill: { height: '100%', borderRadius: 3 },
  });
}

// On Admin's page for a person: their minutes each of the last 30 days,
// and where the time went.
export function PersonTimeInAppCard({ data }: { data: import('../usage/timeInAppApi').PersonTime }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const total = data.days.reduce((s, d) => s + d.secs, 0);
  const active = data.days.filter((d) => d.secs > 0);
  const max = Math.max(60, ...data.days.map((d) => d.secs));
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Time in Hound · last 30 days</Text>
      {total === 0 ? (
        <Text style={styles.note}>No visits recorded yet. They count from the app update that brought this in.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            <View style={styles.stat}>
              <Text style={styles.value}>{minutesText(active.length ? total / active.length : 0)}</Text>
              <Text style={styles.label}>a day they opened it</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.value}>{active.length}/30</Text>
              <Text style={styles.label}>days</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.value}>{minutesText(total)}</Text>
              <Text style={styles.label}>in all</Text>
            </View>
          </View>
          <View style={styles.bars}>
            {data.days.map((d) => (
              <View key={d.day} style={styles.barCol} accessibilityLabel={`${d.day}: ${minutesText(d.secs)}, ${d.visits} visits`}>
                <View style={[styles.bar, { height: `${Math.max(2, (d.secs / max) * 100)}%`, backgroundColor: d.secs ? colors.accent : withAlpha(colors.text, 0.1) }]} />
              </View>
            ))}
          </View>
          <Areas title="Where their time went" areas={data.areas} styles={styles} colors={colors} />
        </>
      )}
    </Card>
  );
}
