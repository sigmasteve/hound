import { createWidget } from 'expo-widgets';
import { weekStart } from '../goals/goals';
import { forNow, type WidgetData } from './widgetModel';
import { withoutNulls } from './withoutNulls';
import { HoundFastingLayout, HoundGoalsLayout, HoundStepsLayout } from './ios/layouts';

// Creating a widget hands its layout to the widget (it's kept in the app
// group), so this runs every time the app starts: imported from index.ts,
// it also brings a new layout from an OTA update. The names match
// app.json's expo-widgets plugin.
const goalsWidget = createWidget<WidgetData>('HoundGoals', HoundGoalsLayout as any);
const stepsWidget = createWidget<WidgetData>('HoundSteps', HoundStepsLayout as any);
// 1.3.0.
const fastingWidget = createWidget<WidgetData>('HoundFasting', HoundFastingLayout as any);

function nextMidnight(now: Date): Date {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d;
}

function nextWeekStart(now: Date): Date {
  const d = weekStart(now);
  d.setDate(d.getDate() + 7);
  return d;
}

// A widget's numbers as the widget can keep them. The timeline is saved in
// the app group's UserDefaults, which only takes property-list values: a
// null (no hound picture yet, no steps goal, no fast going) arrives there
// as NSNull, and iOS refuses the whole timeline without an error, so the
// widget kept the last one with no nulls in it, for weeks (Dec 2026).
// The layouts read a missing value as they read null.
function entry(data: WidgetData, date: Date) {
  return { date, props: withoutNulls(forNow(data, date)) as WidgetData };
}

// Now, from midnight the same numbers with today's goals back at zero, so
// the widget doesn't show yesterday's steps all night, and from the new
// week the weekly goals at zero too.
export async function pushToWidgets(data: WidgetData): Promise<void> {
  const now = new Date();
  const midnight = nextMidnight(now);
  const week = nextWeekStart(now);
  const entries = [entry(data, now), entry(data, midnight)];
  if (week.getTime() > midnight.getTime()) entries.push(entry(data, week));
  goalsWidget.updateTimeline(entries);
  stepsWidget.updateTimeline(entries);
  // The Fasting widget also changes when the goal's reached.
  const open = data.fasting?.open;
  const goalAt = open ? new Date(new Date(open.startedAt).getTime() + open.goalHours * 3600000) : null;
  const fastEntries =
    goalAt && goalAt > now
      ? [...entries, entry(data, goalAt)].sort((a, b) => a.date.getTime() - b.date.getTime())
      : entries;
  fastingWidget.updateTimeline(fastEntries);
}
