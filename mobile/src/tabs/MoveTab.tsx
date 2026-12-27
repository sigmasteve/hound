import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChartLineUpIcon, HeartbeatIcon, MapTrifoldIcon, SneakerMoveIcon, TargetIcon, TimerIcon } from 'phosphor-react-native';
import { MoveScreen } from '../move/MoveScreen';
import { FastingScreen } from '../fasting/FastingScreen';
import { cachedRaceState } from '../train/trainApi';
import { getMyFasting } from '../fasting/fastingApi';
import { isSupabaseConfigured } from '../lib/supabase';
import { useTheme } from '../theme/ThemeContext';
import { useGoals } from '../goals/GoalsContext';
import type { MoveSide, RootStackParamList } from '../navigation/types';
import { TabSwitch } from './TabSwitch';
import { LinkRows } from './LinkRows';
import { tabColor } from './tabColors';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// The Move tab (the five tabs, Dec 2026; Nav2-Nav3 on the design canvas):
// Move and Fasting are its two sides, a switch at the top ("Fasting", not
// "Fast": beside Move it read as moving fast; Steve, Dec 2026). Move is the Move
// screen (today's total, Record, Count reps, Log, routines, strength, the
// race plan, snacks) with the steps pages under it that were on You (Goals,
// Stats & records, Journeys, Health data); Fast is the Fasting screen. The
// Fasting screen's first open asks the age question; an under-16 has no
// Fast side at all.
export function MoveTab({ nav, side, onSide }: { nav: Nav; side: MoveSide; onSide: (s: MoveSide) => void }) {
  const { mode } = useTheme();
  const { goals } = useGoals();
  const [under16, setUnder16] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured) return;
      getMyFasting()
        .then((f) => setUnder16(f?.age === 'under'))
        .catch(() => {});
    }, []),
  );
  const green = tabColor('move', mode);
  const showFast = side === 'fast' && !under16;

  return (
    <View style={{ flex: 1 }}>
      {!under16 && (
        <TabSwitch
          value={showFast ? 'fast' : 'move'}
          onChange={onSide}
          options={[
            { value: 'move', label: 'Move', color: green, Icon: SneakerMoveIcon },
            { value: 'fast', label: 'Fasting', color: tabColor('fast', mode), Icon: TimerIcon },
          ]}
        />
      )}
      {showFast ? (
        <FastingScreen
          embedded
          onBack={() => onSide('move')}
          onOpenPack={(packId) => nav.navigate('FastingPack', { packId })}
          onOpenClub={(clubId) => nav.navigate('Club', { clubId })}
          onPlayGame={(fastId, slot) => nav.navigate('FastingGame', { fastId, slot })}
          onOpenGamesBoard={() => nav.navigate('FastingBoard')}
          onBreathe={() => nav.navigate('BreatheSession', { track: 'calm', level: 1, place: 'fast' })}
        />
      ) : (
        <MoveScreen
          embedded
          onBack={() => nav.popTo('Main', { tab: 'home' })}
          onStartRoutine={(routineId) => nav.navigate('MoveRoutine', { routineId })}
          onBreathe={(track) => nav.navigate('Breathe', { track, place: 'move' })}
          onBeStill={(sessionId, sport) => nav.navigate('BeStillSession', { sessionId, sport, place: 'move' })}
          onStartStrength={(templateId) => nav.navigate('MoveStrength', { templateId })}
          onSnack={() => nav.navigate('MoveSnack', { source: 'self' })}
          onOpenTogether={(packId) => nav.navigate('MoveTogether', { packId })}
          onRecord={() => nav.navigate('Record')}
          onReps={() => nav.navigate('Reps')}
          onPastRecordings={() => nav.navigate('Recordings')}
          onTrain={() => nav.navigate(cachedRaceState()?.plan ? 'Train' : 'TrainSetup')}
          footer={
            <LinkRows
              title="Your steps"
              tint={green}
              rows={[
                { label: 'Goals', Icon: TargetIcon, detail: `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`, onPress: () => nav.navigate('Goals') },
                { label: 'Stats & records', Icon: ChartLineUpIcon, detail: 'Steps, miles, bests', onPress: () => nav.navigate('Stats') },
                { label: 'Journeys', Icon: MapTrifoldIcon, detail: 'Walk a famous course', onPress: () => nav.navigate('Journey') },
                { label: 'Health data', Icon: HeartbeatIcon, detail: 'What synced, and from where', onPress: () => nav.navigate('HealthData') },
              ]}
            />
          }
        />
      )}
    </View>
  );
}
