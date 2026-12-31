import { Linking } from "react-native";
import { mockProvider } from "./mockProvider";
import type { HealthProvider } from "./types";

// An Android phone where Health Connect isn't usable: Android 9-13 without
// the Health Connect app, or with an old one ('get'), or a phone that can't
// have it ('unsupported'). Its platform stays 'mock', so nothing is ever
// saved from it (every writer checks), and every read is empty: Today shows
// "—" and the Health Connect card (HealthConnectCard.tsx), not the sample
// data's 8,432 steps, which used to look like the person's own.
export function noHealthConnectProvider(
  missing: "get" | "unsupported",
): HealthProvider {
  return {
    ...mockProvider,
    platform: "mock",
    platformLabel: "Health Connect",
    missing,
    async isAvailable() {
      return false;
    },
    async getAuthorizationStatus() {
      return "unavailable";
    },
    async requestAuthorization() {
      return "unavailable";
    },
    async getSnapshot() {
      return {
        stepsToday: 0,
        distanceTodayMi: 0,
        restingHeartRateBpm: null,
        latestWeightLb: null,
        source: "Health Connect",
        lastSyncedAt: null,
        stepsReadFailed: true,
      };
    },
    async getWeeklySteps() {
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        out.push({
          date: d.toLocaleDateString(undefined, { weekday: "short" }),
          steps: 0,
        });
      }
      return out;
    },
    async getHeartRateSeries() {
      return [];
    },
    async getWeightSeries() {
      return [];
    },
    async getRecentWorkouts() {
      return [];
    },
    async getDailyStepsSince() {
      return [];
    },
    async getDataSources(days: number) {
      return { days, countedSteps: 0, usingSamsungHealth: false, sources: [] };
    },
    async getDailyWaterSince() {
      return new Map<string, number>();
    },
    async getSleepSince() {
      return [];
    },
    async getStepsSince() {
      return 0;
    },
    async getStepBuckets() {
      return [];
    },
  };
}

const PLAY_APP = "market://details?id=com.google.android.apps.healthdata";
const PLAY_WEB =
  "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata";

// Google Play on Health Connect's page (Install, or Update for an old one).
export function openHealthConnectInPlay(): void {
  Linking.openURL(PLAY_APP).catch(() =>
    Linking.openURL(PLAY_WEB).catch(() => {}),
  );
}
