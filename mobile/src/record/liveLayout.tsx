import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, frame, lineLimit, minimumScaleFactor, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityEnvironment } from 'expo-widgets';
import type { LiveCard } from './liveCard';

// The iPhone Live Activity for a walk, run, hike or ride recorded in Hound
// (0332; Steve, Dec 2026: "can they show up as a live display on the phone
// lock screen"): the Lock Screen and the Dynamic Island. Like the widgets'
// layouts, the function marked 'widget' is turned into a string and run by
// the widget extension, so it can't use anything from outside its own body.
// The clock runs on its own from `base` (a SwiftUI timer) while it isn't
// paused; the miles and pace come with each update from the app.
export function RecordingLiveLayout(props: LiveCard | undefined, env: LiveActivityEnvironment) {
  'widget';
  const dark = env.colorScheme === 'dark';
  const accent = dark ? '#b5abfc' : '#5d5294';
  const red = '#e5484d';
  const amber = '#e0a94f';
  const primary = { type: 'hierarchical', style: 'primary' } as const;
  const secondary = { type: 'hierarchical', style: 'secondary' } as const;
  const p = props;
  const paused = !!p && p.paused;
  const dot = paused ? amber : red;
  const symbol = p ? p.symbol : ('figure.walk' as const);
  const word = p ? p.word : 'Recording';
  const range = p ? { lower: new Date(p.base), upper: new Date(p.base + 24 * 3600000) } : null;
  const clockView = (size: number) =>
    !p || paused || !range ? (
      <Text modifiers={[font({ size, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(paused ? amber : primary)]}>{p ? p.clock : '0:00'}</Text>
    ) : (
      <Text timerInterval={range} countsDown={false} modifiers={[font({ size, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(primary)]} />
    );
  const miles = p ? p.miles : '0.00';
  const pace = p ? `${p.pace} ${p.paceUnit}` : '';

  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ horizontal: 16, vertical: 14 })]}>
        <VStack spacing={4} alignment="center" modifiers={[frame({ width: 44 })]}>
          <Image systemName={symbol} size={26} color={accent} />
          <Text modifiers={[font({ size: 10, weight: 'bold' }), foregroundStyle(accent)]}>HOUND</Text>
        </VStack>
        <VStack spacing={2} alignment="leading">
          <HStack spacing={5}>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(dot)]}>●</Text>
            <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(paused ? amber : secondary)]}>{word}</Text>
          </HStack>
          {clockView(30)}
        </VStack>
        <Spacer />
        <VStack spacing={2} alignment="trailing">
          <Text modifiers={[font({ size: 26, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(primary), lineLimit(1), minimumScaleFactor(0.7)]}>{miles}</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary)]}>{p && p.unitLong ? p.unitLong : 'miles'}</Text>
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), monospacedDigit(), foregroundStyle(secondary), lineLimit(1)]}>{pace}</Text>
        </VStack>
      </HStack>
    ),
    compactLeading: (
      <HStack spacing={3}>
        <Text modifiers={[font({ size: 9 }), foregroundStyle(dot)]}>●</Text>
        <Image systemName={symbol} size={14} color={accent} />
      </HStack>
    ),
    compactTrailing: (
      <Text modifiers={[font({ size: 14, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(primary)]}>{`${miles} ${p && p.unitShort ? p.unitShort : 'mi'}`}</Text>
    ),
    minimal: <Image systemName={symbol} size={14} color={paused ? amber : accent} />,
    expandedLeading: (
      <VStack spacing={2} alignment="leading" modifiers={[padding({ leading: 6 })]}>
        <HStack spacing={4}>
          <Image systemName={symbol} size={14} color={accent} />
          <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(paused ? amber : accent)]}>{word}</Text>
        </HStack>
        {clockView(24)}
      </VStack>
    ),
    expandedTrailing: (
      <VStack spacing={2} alignment="trailing" modifiers={[padding({ trailing: 6 })]}>
        <Text modifiers={[font({ size: 24, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(primary)]}>{miles}</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary)]}>{p && p.unitLong ? p.unitLong : 'miles'}</Text>
      </VStack>
    ),
    expandedBottom: (
      <HStack spacing={6} modifiers={[padding({ horizontal: 6 })]}>
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), monospacedDigit(), foregroundStyle(secondary)]}>{pace}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary)]}>{paused ? (word === 'Auto-paused' ? 'Starts again when you move' : 'Paused · open Hound to resume') : 'Recording in Hound'}</Text>
      </HStack>
    ),
  };
}
