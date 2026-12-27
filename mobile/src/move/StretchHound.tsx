import React from 'react';
import { View } from 'react-native';
import { HoundArt } from '../kennel/HoundArt';
import { useMyMoonLook } from '../kennel/moonApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { useCoachKennel } from '../reps/CoachPieces';

// Your hound in its Kennel look, lying on a mat beside you while you stretch
// (Recover, C2 and C11 on the design canvas). Its idle breathing is the
// Kennel's own animation.
export function StretchHound({ size = 150, mat, mood = 'happy' }: { size?: number; mat: string; mood?: 'happy' | 'sleepy' }) {
  const kennel = useCoachKennel();
  const moon = useMyMoonLook();
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'flex-end',
        height: size * 0.95,
      }}
    >
      <View
        style={{
          position: 'absolute',
          bottom: size * 0.04,
          width: size * 1.25,
          height: size * 0.1,
          borderRadius: size,
          backgroundColor: mat,
        }}
      />
      {kennel ? (
        <HoundArt
          rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
          mood={mood}
          neckId={kennel.neckId}
          headId={kennel.headId}
          faceId={kennel.faceId}
          coatId={kennel.coatId}
          ears={kennel.ears}
          tail={kennel.tail}
          markings={kennel.markings}
          breedId={kennel.breedId}
          bodyId={kennel.bodyId}
          feetId={kennel.feetId}
          moon={moon}
          pose="lie"
          size={size}
        />
      ) : (
        <HoundArt rank="pup" mood={mood} pose="lie" size={size} />
      )}
    </View>
  );
}

export function useStretchHoundName(): string {
  const kennel = useCoachKennel();
  return kennel?.name || 'your hound';
}
