import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CheckIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ToggleRow } from '../components/Selectable';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import * as notifications from '../notifications/supabaseNotifications';
import {
  getGameCallPushEnabled,
  getNewsPushEnabled,
  getSocialPushEnabled,
  setGameCallPushEnabled,
  setNewsPushEnabled,
  setSocialPushEnabled,
} from '../social/social';
import {
  askForPush,
  getPushPermission,
  openPhoneSettings,
  syncPushRegistration,
  type PushPermission,
} from '../notifications/pushPermission';
import { getBoardPushEnabled, setBoardPushEnabled } from '../rank/moveBoardApi';
import { getRivalryPushEnabled, setRivalryPushEnabled } from '../rivalries/rivalriesApi';
import { getStreakPushEnabled, setStreakPushEnabled } from '../houndStreak/houndStreakApi';
import { ChatPushSwitch } from '../together/chatPieces';
import { useTheme } from '../theme/ThemeContext';
import { makeSettingsStyles } from './settingsStyles';
import { SettingsFrame } from './SettingsFrame';
import { PAGE_TITLE } from './pages';

// Settings → Notifications, a page of its own (Jan 2027): the phone's own
// permission, Push and Email for everything at once, chat messages, then
// every alert with its Push and Email, all showing (they used to sit in an
// "Advanced" fold at the bottom of one long Settings screen).
export function NotificationsPage() {
  const { user } = useAuth();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);

  // Login-reminder preferences live on the real profiles row — there's no
  // sample-fallback version of this like other screens have, since
  // without a real backend there's nothing to check someone into daily.
  // null while unresolved (mirrors HomeScreen's loadingPrimary) so the
  // toggles don't flash a default before the real values load.
  const [pushEnabled, setPushEnabledState] = useState<boolean | null>(null);
  const [emailEnabled, setEmailEnabledState] = useState<boolean | null>(null);
  const [savingChannel, setSavingChannel] = useState<'push' | 'email' | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      notifications
        .getPreferences(user.id)
        .then((prefs) => {
          setPushEnabledState(prefs.pushEnabled);
          setEmailEnabledState(prefs.emailEnabled);
        })
        .catch(() => {
          // Leave the toggles unresolved (still hidden, see the render
          // below) rather than guessing a default.
        });
    }, [user?.id]),
  );

  // The phone's own notification setting (src/notifications/
  // pushPermission.ts). The toggles below are Hound's preferences — they
  // read as on by default — but nothing reaches a phone that hasn't
  // allowed notifications, so say so. Re-checked when coming back from
  // the phone's Settings, and registers the phone if they turned it on
  // there.
  const [phonePush, setPhonePush] = useState<PushPermission | null>(null);
  const phonePushRef = useRef<PushPermission | null>(null);
  const [askingPush, setAskingPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      const check = () =>
        getPushPermission().then((p) => {
          const prev = phonePushRef.current;
          if (p === 'granted' && prev && prev !== 'granted' && user?.id) syncPushRegistration(user.id);
          phonePushRef.current = p;
          setPhonePush(p);
        });
      check();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') check();
      });
      return () => sub.remove();
    }, [user?.id]),
  );
  const turnOnPhonePush = async () => {
    if (!user?.id) return;
    setAskingPush(true);
    const p = await askForPush(user.id);
    phonePushRef.current = p;
    setPhonePush(p);
    setAskingPush(false);
  };

  // Two of the three Alerts, each its own Push + Email pair — see
  // notifications/types.ts's own comment on why the third (proximity)
  // isn't part of this shape.
  const [staleDataPushEnabled, setStaleDataPushEnabledState] = useState<boolean | null>(null);
  const [staleDataEmailEnabled, setStaleDataEmailEnabledState] = useState<boolean | null>(null);
  const [dailyStandingsPushEnabled, setDailyStandingsPushEnabledState] = useState<boolean | null>(null);
  const [dailyStandingsEmailEnabled, setDailyStandingsEmailEnabledState] = useState<boolean | null>(null);
  const [savingAlert, setSavingAlert] = useState<
    'staleDataPush' | 'staleDataEmail' | 'dailyStandingsPush' | 'dailyStandingsEmail' | null
  >(null);

  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      notifications
        .getAlertPreferences(user.id)
        .then((prefs) => {
          setStaleDataPushEnabledState(prefs.staleDataPushEnabled);
          setStaleDataEmailEnabledState(prefs.staleDataEmailEnabled);
          setDailyStandingsPushEnabledState(prefs.dailyStandingsPushEnabled);
          setDailyStandingsEmailEnabledState(prefs.dailyStandingsEmailEnabled);
        })
        .catch(() => {
          // Same "leave it unresolved rather than guess" reasoning the
          // login-reminder fetch above uses.
        });
    }, [user?.id]),
  );

  // Nudges and reactions from friends (0082_nudges_reactions.sql). Loaded
  // on its own, so the rest of the card still shows before 0082 has run.
  const [socialPushEnabled, setSocialPushEnabledState] = useState<boolean | null>(null);
  const [savingSocialPush, setSavingSocialPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getSocialPushEnabled(user.id).then(setSocialPushEnabledState);
    }, [user?.id]),
  );
  const toggleSocialPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingSocialPush(true);
    try {
      await setSocialPushEnabled(user.id, next);
      setSocialPushEnabledState(next);
    } catch (err) {
      Alert.alert('Nudges, reactions & trash talk', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingSocialPush(false);
    }
  };

  // News and challenge invites from Hound (0228): separate from game and
  // friend pushes, so turning it off never stops those.
  const [newsPushEnabled, setNewsPushEnabledState] = useState<boolean | null>(null);
  const [savingNewsPush, setSavingNewsPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getNewsPushEnabled(user.id).then(setNewsPushEnabledState);
    }, [user?.id]),
  );
  const toggleNewsPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingNewsPush(true);
    try {
      await setNewsPushEnabled(user.id, next);
      setNewsPushEnabledState(next);
    } catch (err) {
      Alert.alert('News and challenge invites', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingNewsPush(false);
    }
  };

  // The Move board and Fetch Trail (0359): someone passed you, yesterday's
  // place at 10 AM, someone beat your score. Null before 0359 (no row).
  const [boardPushEnabled, setBoardPushEnabledState] = useState<boolean | null>(null);
  const [savingBoardPush, setSavingBoardPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getBoardPushEnabled(user.id).then(setBoardPushEnabledState);
    }, [user?.id]),
  );
  // Rivalries (0413): the lead changing, the evening's standing, the result.
  const [rivalryPushEnabled, setRivalryPushEnabledState] = useState<boolean | null>(null);
  const [savingRivalryPush, setSavingRivalryPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getRivalryPushEnabled(user.id).then(setRivalryPushEnabledState);
    }, [user?.id]),
  );
  const toggleRivalryPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingRivalryPush(true);
    try {
      await setRivalryPushEnabled(user.id, next);
      setRivalryPushEnabledState(next);
    } catch (err) {
      Alert.alert('Rivalries', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingRivalryPush(false);
    }
  };
  // The Hound streak (0458): the 7 PM reminder while today isn't kept.
  const [streakPushEnabled, setStreakPushEnabledState] = useState<boolean | null>(null);
  const [savingStreakPush, setSavingStreakPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getStreakPushEnabled(user.id).then(setStreakPushEnabledState);
    }, [user?.id]),
  );
  const toggleStreakPush = async (next: boolean) => {
    setSavingStreakPush(true);
    try {
      await setStreakPushEnabled(next);
      setStreakPushEnabledState(next);
    } catch (err) {
      Alert.alert('Hound streak', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingStreakPush(false);
    }
  };
  const toggleBoardPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingBoardPush(true);
    try {
      await setBoardPushEnabled(user.id, next);
      setBoardPushEnabledState(next);
    } catch (err) {
      Alert.alert('Move board & Fetch Trail', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingBoardPush(false);
    }
  };

  const toggleStaleDataPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingAlert('staleDataPush');
    try {
      await notifications.setStaleDataPushEnabled(user.id, next);
      setStaleDataPushEnabledState(next);
    } catch (err) {
      Alert.alert('Stale data alert', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingAlert(null);
    }
  };

  const toggleStaleDataEmail = async (next: boolean) => {
    if (!user?.id) return;
    setSavingAlert('staleDataEmail');
    try {
      await notifications.setStaleDataEmailEnabled(user.id, next);
      setStaleDataEmailEnabledState(next);
    } catch (err) {
      Alert.alert('Stale data alert', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingAlert(null);
    }
  };

  const toggleDailyStandingsPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingAlert('dailyStandingsPush');
    try {
      await notifications.setDailyStandingsPushEnabled(user.id, next);
      setDailyStandingsPushEnabledState(next);
    } catch (err) {
      Alert.alert('Daily standings alert', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingAlert(null);
    }
  };

  const toggleDailyStandingsEmail = async (next: boolean) => {
    if (!user?.id) return;
    setSavingAlert('dailyStandingsEmail');
    try {
      await notifications.setDailyStandingsEmailEnabled(user.id, next);
      setDailyStandingsEmailEnabledState(next);
    } catch (err) {
      Alert.alert('Daily standings alert', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingAlert(null);
    }
  };

  // "Fire it now" buttons for the three cron-driven notification jobs —
  // only ever rendered for user?.isAdmin below, a real database-set flag
  // (see 0021_admin_flag.sql), same gate the Edge Functions themselves
  // enforce (see each one's own comment) alongside the cron job's own
  // service-role call. Deliberately not also gated on __DEV__: that's
  // only ever true through Metro's own dev server, not an installed
  // TestFlight/production build, which is how this app actually gets
  // tested day to day. Lets the two new Alerts toggles (and Login
  // reminders) get tested in minutes instead of waiting for tomorrow's
  // schedule.

  const togglePush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingChannel('push');
    try {
      await notifications.setPushEnabled(user.id, next);
      setPushEnabledState(next);
    } catch (err) {
      Alert.alert('Push reminders', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingChannel(null);
    }
  };

  const toggleEmail = async (next: boolean) => {
    if (!user?.id) return;
    setSavingChannel('email');
    try {
      await notifications.setEmailEnabled(user.id, next);
      setEmailEnabledState(next);
    } catch (err) {
      Alert.alert('Email reminders', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingChannel(null);
    }
  };

  // The six toggles above used to show as two separate cards with no
  // A friend calling you into Hound Legends (0510). Null before 0510 has run:
  // the row is left out.
  const [gameCallPushEnabled, setGameCallPushEnabledState] = useState<boolean | null>(null);
  const [savingGameCallPush, setSavingGameCallPush] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      getGameCallPushEnabled(user.id).then(setGameCallPushEnabledState);
    }, [user?.id]),
  );
  const toggleGameCallPush = async (next: boolean) => {
    if (!user?.id) return;
    setSavingGameCallPush(true);
    try {
      await setGameCallPushEnabled(user.id, next);
      setGameCallPushEnabledState(next);
    } catch (err) {
      Alert.alert('Game invites from friends', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingGameCallPush(false);
    }
  };

  // single on/off switch — every user had to visit three group headers
  // just to turn push (or email) off entirely. These two "everything at
  // once" toggles drive all three category toggles together; the
  // category-level controls are in the alerts card underneath, for
  // anyone who wants push for one thing but not another.
  const [masterToggling, setMasterToggling] = useState<'push' | 'email' | null>(null);
  const allPushEnabled =
    pushEnabled === true &&
    staleDataPushEnabled === true &&
    dailyStandingsPushEnabled === true &&
    socialPushEnabled !== false &&
    gameCallPushEnabled !== false &&
    newsPushEnabled !== false &&
    boardPushEnabled !== false &&
    rivalryPushEnabled !== false &&
    streakPushEnabled !== false;
  const allEmailEnabled =
    emailEnabled === true && staleDataEmailEnabled === true && dailyStandingsEmailEnabled === true;

  const toggleMasterPush = async (next: boolean) => {
    setMasterToggling('push');
    await Promise.all([
      togglePush(next),
      toggleStaleDataPush(next),
      toggleDailyStandingsPush(next),
      socialPushEnabled !== null ? toggleSocialPush(next) : Promise.resolve(),
      gameCallPushEnabled !== null ? toggleGameCallPush(next) : Promise.resolve(),
      newsPushEnabled !== null ? toggleNewsPush(next) : Promise.resolve(),
      boardPushEnabled !== null ? toggleBoardPush(next) : Promise.resolve(),
      rivalryPushEnabled !== null ? toggleRivalryPush(next) : Promise.resolve(),
      streakPushEnabled !== null ? toggleStreakPush(next) : Promise.resolve(),
    ]);
    setMasterToggling(null);
  };

  const toggleMasterEmail = async (next: boolean) => {
    setMasterToggling('email');
    await Promise.all([toggleEmail(next), toggleStaleDataEmail(next), toggleDailyStandingsEmail(next)]);
    setMasterToggling(null);
  };

  const ready =
    pushEnabled !== null &&
    emailEnabled !== null &&
    staleDataPushEnabled !== null &&
    staleDataEmailEnabled !== null &&
    dailyStandingsPushEnabled !== null &&
    dailyStandingsEmailEnabled !== null;

  return (
    <SettingsFrame title={PAGE_TITLE.notifications}>
      {!isSupabaseConfigured || !user ? null : !ready ? (
        <Text style={styles.footNote}>Loading…</Text>
      ) : (
        <>
          <Card style={{ gap: 16 }} elevated={false}>
            <Text style={styles.footNote}>
              Covers Tag catch alerts, stale-data alerts, daily standings, and nudges, reactions and trash talk. Goal
              reminders are set in Goals.
            </Text>
            {phonePush === 'denied' && (
              <View style={styles.phonePushNote}>
                <Text style={styles.phonePushText}>
                  Notifications are turned off for Hound on this phone, so pushes can&rsquo;t reach you. Turn them on in
                  your phone&rsquo;s Settings.
                </Text>
                <Button label="Open Settings" small variant="secondary" onPress={openPhoneSettings} />
              </View>
            )}
            {phonePush === 'undetermined' && (
              <View style={styles.phonePushNote}>
                <Text style={styles.phonePushText}>
                  This phone isn&rsquo;t set up for push yet, so pushes can&rsquo;t reach you.
                </Text>
                <Button
                  label={askingPush ? 'Turning on…' : 'Turn on'}
                  small
                  variant="primary"
                  disabled={askingPush}
                  onPress={turnOnPhonePush}
                />
              </View>
            )}
            <ToggleRow
              label="Push notifications"
              note={masterToggling === 'push' ? 'Saving…' : 'Sent to this device'}
              value={allPushEnabled}
              onChange={toggleMasterPush}
            />
            <ToggleRow
              label="Email notifications"
              note={masterToggling === 'email' ? 'Saving…' : (user?.email ?? '')}
              value={allEmailEnabled}
              onChange={toggleMasterEmail}
            />
            <ChatPushSwitch />
          </Card>

          <Card style={{ gap: 10 }} elevated={false}>
            <Text style={text.h4}>Each alert</Text>

            {/* One row per alert, with Push and Email side by side, instead
                of a heading and two switches for each (eleven switches in a
                long list). A third alert ("Someone closes within 2 miles of
                me") would belong here too, but needs live GPS tracking the
                app doesn't have — see notifications/types.ts. */}
            <View>
              <View style={styles.alertTableHead}>
                <Text style={[styles.alertTableHeadText, { flex: 1 }]}>Alert</Text>
                <Text style={[styles.alertTableHeadText, styles.alertCell]}>Push</Text>
                <Text style={[styles.alertTableHeadText, styles.alertCell]}>Email</Text>
              </View>
              {[
                {
                  key: 'login',
                  title: 'Login reminders & Tag catches',
                  sub: '9pm if you haven’t opened Hound that day, and when someone catches you in Tag',
                  push: { on: !!pushEnabled, saving: savingChannel === 'push', toggle: togglePush },
                  email: { on: !!emailEnabled, saving: savingChannel === 'email', toggle: toggleEmail },
                },
                {
                  key: 'stale',
                  title: 'You haven’t synced in a day',
                  sub: '6pm your time, any challenge',
                  push: {
                    on: !!staleDataPushEnabled,
                    saving: savingAlert === 'staleDataPush',
                    toggle: toggleStaleDataPush,
                  },
                  email: {
                    on: !!staleDataEmailEnabled,
                    saving: savingAlert === 'staleDataEmail',
                    toggle: toggleStaleDataEmail,
                  },
                },
                {
                  key: 'standings',
                  title: 'Daily standings',
                  sub: '8pm your time, step races',
                  push: {
                    on: !!dailyStandingsPushEnabled,
                    saving: savingAlert === 'dailyStandingsPush',
                    toggle: toggleDailyStandingsPush,
                  },
                  email: {
                    on: !!dailyStandingsEmailEnabled,
                    saving: savingAlert === 'dailyStandingsEmail',
                    toggle: toggleDailyStandingsEmail,
                  },
                },
                ...(socialPushEnabled !== null
                  ? [
                      {
                        key: 'social',
                        title: 'Nudges, reactions & trash talk',
                        sub: 'When someone nudges you, reacts, or talks trash',
                        push: { on: socialPushEnabled, saving: savingSocialPush, toggle: toggleSocialPush },
                        email: null,
                      },
                    ]
                  : []),
                ...(gameCallPushEnabled !== null
                  ? [
                      {
                        key: 'game_call',
                        title: 'Game invites from friends',
                        sub: 'When a friend calls you into Hound Legends, 9 AM to 8 PM, 3 a day at most',
                        push: { on: gameCallPushEnabled, saving: savingGameCallPush, toggle: toggleGameCallPush },
                        email: null,
                      },
                    ]
                  : []),
                ...(boardPushEnabled !== null
                  ? [
                      {
                        key: 'board',
                        title: 'Move board & Fetch Trail',
                        sub: 'When someone passes you, and yesterday’s place at 10 AM: at most one of each a day',
                        push: { on: boardPushEnabled, saving: savingBoardPush, toggle: toggleBoardPush },
                        email: null,
                      },
                    ]
                  : []),
                ...(streakPushEnabled !== null
                  ? [
                      {
                        key: 'hound_streak',
                        title: 'Hound streak',
                        sub: 'At 7 PM if today isn’t kept yet, for streaks of 3 days or more',
                        push: { on: streakPushEnabled, saving: savingStreakPush, toggle: toggleStreakPush },
                        email: null,
                      },
                    ]
                  : []),
                ...(rivalryPushEnabled !== null
                  ? [
                      {
                        key: 'rivalry',
                        title: 'Rivalries',
                        sub: 'When the lead changes, your team’s standing in the evening, and the result',
                        push: { on: rivalryPushEnabled, saving: savingRivalryPush, toggle: toggleRivalryPush },
                        email: null,
                      },
                    ]
                  : []),
                ...(newsPushEnabled !== null
                  ? [
                      {
                        key: 'news',
                        title: 'News and challenge invites',
                        sub: 'From Hound, at most one a day: new Global challenges to join and what’s new',
                        push: { on: newsPushEnabled, saving: savingNewsPush, toggle: toggleNewsPush },
                        email: null,
                      },
                    ]
                  : []),
              ].map((row) => (
                <View key={row.key} style={styles.alertTableRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.alertGroupLabel}>{row.title}</Text>
                    <Text style={styles.footNote}>{row.sub}</Text>
                  </View>
                  {[row.push, row.email].map((cell, i) => (
                    <View key={i} style={styles.alertCell}>
                      {cell ? (
                        <Pressable
                          onPress={() => cell.toggle(!cell.on)}
                          disabled={cell.saving}
                          hitSlop={8}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: cell.on }}
                          accessibilityLabel={`${row.title}, ${i === 0 ? 'push' : 'email'}`}
                          style={[styles.alertBox, cell.on && styles.alertBoxOn, cell.saving && { opacity: 0.5 }]}
                        >
                          {cell.on && <CheckIcon size={14} color="#fff" weight="bold" />}
                        </Pressable>
                      ) : (
                        <Text style={styles.footNote}>—</Text>
                      )}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </Card>
        </>
      )}
    </SettingsFrame>
  );
}
