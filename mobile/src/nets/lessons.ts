import type { NetsLesson } from '../challenges/netsApi';

// Cricket Nets' lessons (0375): one a day, on the card before the day's
// first ball while Training is on (an admin's switch per game). Each says
// what the day teaches in a few short lines, a baseball comparison for
// people who know that game, and the words to know. With Training off the
// card and the comparisons go and the calls stay short: the game for people
// who already play (Steve, Dec 2026: India first, to validate it, "before
// making it a more global game").

export interface NetsLessonInfo {
  title: string;
  kicker: string;
  lines: string[];
  baseball: string;
  words: { word: string; means: string }[];
  // The one line over the pitch, Training on or off.
  short: string;
}

export const LESSONS: Record<NetsLesson, NetsLessonInfo> = {
  basics: {
    title: 'Guard your stumps',
    kicker: 'Lesson 1 · the basics',
    lines: [
      'The bowler bounces the ball off the pitch at the three stumps behind you.',
      'Hit the stumps and you’re out: bowled. One is all it takes.',
      'Hit the ball to score: 1 or 2 into the gaps, 4 along the ground to the rope, 6 over it.',
      'Wide of the stumps? You don’t have to swing. Leave it.',
    ],
    baseball: 'Like batting, but you protect the stumps instead of a strike zone, and the ball bounces first.',
    words: [
      { word: 'Over', means: '6 balls from one bowler' },
      { word: 'Stumps', means: 'the 3 sticks behind you' },
      { word: 'Bowled', means: 'out: it hit the stumps' },
      { word: 'Run', means: 'a point' },
    ],
    short: 'Guard the stumps; leave the wide ones.',
  },
  boundaries: {
    title: 'Fours and sixes',
    kicker: 'Lesson 2 · boundaries',
    lines: [
      'A full ball bounces near you: lean in and drive it.',
      'A short ball bounces early and sits up: pull it or cut it.',
      'Tap early and it goes to the leg side (your left); late, to the off side.',
      'Along the ground to the rope is 4. Over it in the air is 6.',
    ],
    baseball: 'A six is cricket’s home run. A four is like a ground-rule double.',
    words: [
      { word: 'Four', means: 'reaches the rope on the ground' },
      { word: 'Six', means: 'clears the rope in the air' },
      { word: 'Drive', means: 'hit a full ball straight back' },
      { word: 'Pull', means: 'hit a short ball to the leg side' },
    ],
    short: 'Full: drive it. Short: pull it.',
  },
  length: {
    title: 'Read the length',
    kicker: 'Lesson 3 · length',
    lines: [
      'Where it bounces is its length. Watch for the puff of dust.',
      'Full (near you): drive it.',
      'Good length (the middle): the hardest ball. Block it or leave it.',
      'Short (far from you): it comes up high. Pull it.',
    ],
    baseball: 'Reading the length is like reading the pitch: where it’ll be when it reaches you.',
    words: [
      { word: 'Full', means: 'bounces near the batter' },
      { word: 'Good length', means: 'the bowler’s best' },
      { word: 'Short', means: 'bounces early, comes up' },
      { word: 'Yorker', means: 'right at your toes' },
    ],
    short: 'Watch where it bounces, then pick the shot.',
  },
  spin: {
    title: 'Spin',
    kicker: 'Lesson 4 · spin',
    lines: [
      'Spin is slow, about 50 mph, and turns after it bounces.',
      'Watch the bounce, then tap where the ball has gone, not where it was.',
      'Slow means more time: wait for it, then tap.',
    ],
    baseball: 'A curveball, except it breaks off the ground instead of in the air.',
    words: [
      { word: 'Spin', means: 'slow, turns off the pitch' },
      { word: 'Turn', means: 'how far it moves after the bounce' },
      { word: 'Off side', means: 'your right, for a right-hander' },
      { word: 'Leg side', means: 'your left' },
    ],
    short: 'It turns after the bounce: follow it.',
  },
  out: {
    title: 'How you’re out',
    kicker: 'Lesson 5 · getting out',
    lines: [
      'Bowled: it hits the stumps.',
      'Caught: you hit it in the air and a fielder catches it.',
      'Caught behind: a thin edge off the bat to the keeper.',
      'Each wicket costs 5 today. Leaving a wide ball is safe.',
    ],
    baseball: 'Caught is a fly out. Caught behind is a foul tip held for strike three.',
    words: [
      { word: 'Wicket', means: 'an out (and the stumps)' },
      { word: 'Caught', means: 'out: caught on the full' },
      { word: 'Edge', means: 'off the side of the bat' },
      { word: 'Keeper', means: 'the catcher, behind you' },
    ],
    short: 'A wicket costs 5. Leave what you can’t hit.',
  },
  bowl: {
    title: 'You bowl today',
    kicker: 'The bowling day',
    lines: [
      'Bowl it, don’t throw it: the ball bounces once on the way.',
      'Pick pace, spin or a yorker, tap where it should bounce, and let it go as the ring meets the circle.',
      'A good length on the stumps is the hardest to hit. The same ball twice gets hit: mix it up.',
      'You start with 30: each run they score comes off it, and each wicket adds 10.',
    ],
    baseball: 'Pitching, but where it bounces is the location, and there are no balls or strikes.',
    words: [
      { word: 'Line', means: 'how far across it is' },
      { word: 'Length', means: 'where it bounces' },
      { word: 'Dot ball', means: 'a ball with no runs' },
      { word: 'Yorker', means: 'at the batter’s toes' },
    ],
    short: '30 to start: runs come off, wickets add 10.',
  },
  super: {
    title: 'The super over',
    kicker: 'The last day',
    lines: [
      'Today’s over counts double.',
      'Leave the wide ones, drive the full ones, pull the short ones.',
      'A wicket costs 5 before it doubles, so don’t chase everything.',
    ],
    baseball: 'Extra innings, with everything riding on one over.',
    words: [
      { word: 'Super over', means: 'one over to decide it' },
      { word: '×2', means: 'today’s over counts double' },
    ],
    short: 'Super over: today counts double.',
  },
};

// After a ball, while Training is on: what just happened, in plain words,
// with the baseball comparison where there is one.
export function explainShot(outcome: string, how: string, wicketCost: number): string {
  if (outcome === '6') return 'SIX: over the rope in the air, 6 runs. Cricket’s home run.';
  if (outcome === '4') return 'FOUR: it reached the rope along the ground, 4 runs. Like a ground-rule double.';
  if (outcome === 'W') {
    if (how === 'bowled') return `Bowled: the ball hit your stumps. You’re out, and one is all it takes. That costs ${wicketCost} today.`;
    if (how === 'caught_behind') return `Caught behind: a thin edge to the keeper. Like a foul tip held for strike three. That costs ${wicketCost}.`;
    return `Caught: in the air to a fielder. A fly out. That costs ${wicketCost}.`;
  }
  if (how === 'edge') return 'An edge off the side of the bat, still worth a run: you ran to the other end.';
  if (outcome === '1' || outcome === '2') return `${outcome === '1' ? 'One run' : 'Two runs'}: into the gap, and you ran between the stumps while they fetched it.`;
  if (how === 'left') return 'Left alone: it was wide of the stumps, so no swing and no harm. Like taking a ball.';
  if (how === 'beaten') return 'Beaten: you missed it, but it missed the stumps too. A dot ball: no runs, no out.';
  return 'A dot ball: no runs off it.';
}

export function explainBowl(outcome: string, how: string, bowlWicket: number): string {
  if (outcome === 'W') return how === 'bowled' ? `Bowled them! Through to the stumps: +${bowlWicket}.` : `Caught! You found the edge: +${bowlWicket}.`;
  if (outcome === '0') return 'A dot ball: they couldn’t score off it. That’s a good ball.';
  if (outcome === '4' || outcome === '6') return `They hit it to the rope: ${outcome} comes off your 30. Try a different length or ball.`;
  return `${outcome === '1' ? 'One run' : `${outcome} runs`} off your 30: worked into a gap.`;
}
