import React from 'react';
import { Pressable, View } from 'react-native';
import { PauseIcon, PlayIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { LiveDot } from '../home/LiveDot';
import { liveClock, useLiveClock, useLiveSession } from '../home/liveSession';
import { pauseOpenStretch, resumeOpenStretch } from './openStretch';
import { StretchHound } from './StretchHound';

// Just stretch while it goes, at the top of Move and of Start a session
// (Steve, Dec 2026: "Nothing on Move shows I'm stretching ... I almost
// clicked Just stretch again"): the clock running, Pause / Resume, Open.
export function StretchLiveCard({ onOpen }: { onOpen: () => void }) {
  const live = useLiveSession();
  const s = live?.kind === 'stretch' ? live : null;
  const secs = useLiveClock(s);
  const { colors } = useTheme();
  if (!s) return null;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${s.paused ? 'Stretch paused' : 'Stretching'}, ${liveClock(secs)}. Open`}
      style={{
        borderRadius: 18,
        padding: 14,
        gap: 12,
        backgroundColor: withAlpha(colors.amber, 0.14),
        borderWidth: 1.5,
        borderColor: colors.amber,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 84, height: 64, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <StretchHound size={60} mat={withAlpha(colors.amber, 0.4)} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <LiveDot paused={s.paused} size={10} />
            <Text style={{ fontSize: 13, fontFamily: font.headingSemibold, letterSpacing: 0.6, color: colors.amber }}>{s.paused ? 'PAUSED' : 'STRETCHING'} · JUST STRETCH</Text>
          </View>
          <Text style={{ fontSize: 34, fontFamily: font.heading, color: colors.text, fontVariant: ['tabular-nums'] }}>{liveClock(secs)}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label={s.paused ? 'Resume' : 'Pause'}
          icon={s.paused ? <PlayIcon size={16} color={colors.text} weight="fill" /> : <PauseIcon size={16} color={colors.text} weight="fill" />}
          style={{ flex: 1 }}
          onPress={() => (s.paused ? resumeOpenStretch() : pauseOpenStretch())}
        />
        <Button label="Open" variant="primary" style={{ flex: 1.4 }} onPress={onOpen} />
      </View>
    </Pressable>
  );
}
