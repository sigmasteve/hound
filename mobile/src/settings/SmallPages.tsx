import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { CelebrationSettings } from '../celebrate/CelebrationSettings';
import { TodaySettings } from '../home/TodaySettings';
import { AdPrivacyCard } from '../ads/AdPrivacyCard';
import { WatchSettings } from '../watch/WatchSettings';
import { TogetherPrivacySettings } from '../together/chatPieces';
import { getFeatureNewest, setFeatureNewest } from '../challenges/todayFeature';
import { saveMyUses, useMyUses } from '../onboarding/myUses';
import { UsesPicker, pickedFromUses, usesFromPicked, type UseId } from '../onboarding/UsesStep';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { useTheme } from '../theme/ThemeContext';
import { makeSettingsStyles } from './settingsStyles';
import { SettingsFrame } from './SettingsFrame';
import { PAGE_TITLE } from './pages';

// Settings → Today & celebrations (the Today and Celebrations cards).
export function TodayPage() {
  // Whether Today features your newest challenge when none is pinned
  // (todayFeature.ts). Null until loaded.
  const [featureNewest, setFeatureNewestState] = useState<boolean | null>(null);
  useEffect(() => {
    getFeatureNewest().then(setFeatureNewestState);
  }, []);
  const toggleFeatureNewest = (next: boolean) => {
    setFeatureNewestState(next);
    setFeatureNewest(next).catch(() => setFeatureNewestState(!next));
  };
  return (
    <SettingsFrame title={PAGE_TITLE.today}>
      <TodaySettings featureNewest={featureNewest} onToggleFeatureNewest={toggleFeatureNewest} />
      <CelebrationSettings />
    </SettingsFrame>
  );
}

// Settings → Together & privacy (Together (0433): sharing walks and runs,
// read receipts, who's blocked; and Ads & privacy where it applies).
export function TogetherPage() {
  const { user } = useAuth();
  return (
    <SettingsFrame title={PAGE_TITLE.together}>
      {isSupabaseConfigured && user && <TogetherPrivacySettings />}
      <AdPrivacyCard />
    </SettingsFrame>
  );
}

// Settings → Apple Watch & widgets (0189).
export function WatchPage() {
  return (
    <SettingsFrame title={PAGE_TITLE.watch}>
      <WatchSettings />
    </SettingsFrame>
  );
}

// Settings → What you use Hound for: the wizard's checkboxes (0272), which
// K-08's interests folded into.
export function UsesPage() {
  const { colors } = useTheme();
  const styles = React.useMemo(() => makeSettingsStyles(colors), [colors]);
  const myUses = useMyUses();
  const [usesSaving, setUsesSaving] = useState(false);
  const toggleUse = async (id: UseId) => {
    if (!myUses) return;
    setUsesSaving(true);
    try {
      const picked = pickedFromUses(myUses);
      await saveMyUses(usesFromPicked(picked.includes(id) ? picked.filter((u) => u !== id) : [...picked, id], myUses));
    } catch (e) {
      Alert.alert("Couldn't save that", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setUsesSaving(false);
    }
  };
  return (
    <SettingsFrame title={PAGE_TITLE.uses}>
      <Card style={{ gap: 12 }} elevated={false}>
        <Text style={styles.footNote}>
          Only you see this. Hound suggests challenges to match, and Intermittent fasting puts Fasting in Your day on
          Today.
        </Text>
        {myUses === null ? (
          <Text style={styles.footNote}>Loading…</Text>
        ) : (
          <View pointerEvents={usesSaving ? 'none' : 'auto'}>
            <UsesPicker picked={pickedFromUses(myUses)} onToggle={toggleUse} />
          </View>
        )}
      </Card>
    </SettingsFrame>
  );
}
