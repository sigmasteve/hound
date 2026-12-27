// Be still's sessions (0472; S1 on the design canvas): what each one says and
// when. Lines are [seconds from the start, words]; the voice speaks each at its
// time (expo-speech on 1.4.0), and the words show on screen as they're said.
// The server keeps only each session's id, kind and length.

export type StillKind = 'wind' | 'sleep';
export type StillVoice = 'spoken' | 'words' | 'off';
export type StillSound = 'rain' | 'crickets' | 'fire' | 'brown' | 'quiet';
export type Line = [number, string];

export interface StillSession {
  id: string;
  kind: StillKind;
  title: string;
  sub: string;
  // Minutes the voice runs (Just sound: none, its length is the timer).
  minutes: number;
  // A calm breath ring under the words (in 4, out 6) while it runs.
  ring: boolean;
  lines: (name: string) => Line[];
}

export const STILL_INDIGO = '#8a8fe0';

export const SOUNDS: { id: StillSound; label: string }[] = [
  { id: 'rain', label: 'Rain' },
  { id: 'crickets', label: 'Crickets' },
  { id: 'fire', label: 'Fire' },
  { id: 'brown', label: 'Brown noise' },
  { id: 'quiet', label: 'Quiet' },
];

// Minutes the sound plays on after the voice ends.
export const TIMERS: { min: number; label: string }[] = [
  { min: 0, label: 'With the voice' },
  { min: 15, label: '+15 min' },
  { min: 30, label: '+30 min' },
  { min: 60, label: '1 hour' },
];

// Just sound's lengths.
export const SOUND_ONLY: number[] = [15, 30, 60, 90];

// Spreads lines evenly from `from` to `to` seconds.
function spread(from: number, to: number, words: string[]): Line[] {
  const step = words.length > 1 ? (to - from) / (words.length - 1) : 0;
  return words.map((w, i) => [Math.round(from + i * step), w]);
}

const BREATH_IN = ['Breathe in through your nose, slowly.', 'And let it go, longer on the way out.', 'In again, filling up low in your belly.', 'And out, softer.'];

// A body scan, head to toe or toe to head, at a pace.
function scan(parts: [string, string][], from: number, to: number): Line[] {
  const out: string[] = [];
  for (const [part, cue] of parts) {
    out.push(`Bring your attention to your ${part}.`);
    out.push(cue);
  }
  return spread(from, to, out);
}

const DOWN: [string, string][] = [
  ['forehead', 'Let it smooth out. Nothing to work out right now.'],
  ['jaw', 'Unclench it. Let your teeth part a little.'],
  ['shoulders', 'Let them drop away from your ears.'],
  ['arms', 'Heavy, all the way down to your fingertips.'],
  ['chest', 'Feel it rise and fall on its own.'],
  ['belly', 'Soft. Let it move with each breath.'],
  ['lower back', 'Let it sink into what’s under you.'],
  ['hips', 'Heavy and still.'],
  ['legs', 'Let the day drain out of them.'],
  ['feet', 'Warm, heavy, done for the day.'],
];

export const SESSIONS: StillSession[] = [
  {
    id: 'letgo',
    kind: 'wind',
    title: 'Let the day go',
    sub: 'Slow breaths and a few words',
    minutes: 5,
    ring: true,
    lines: (name) => [
      [3, `Settle in. ${name} is right here with you.`],
      [12, 'Sit or lie down, somewhere comfortable.'],
      [22, BREATH_IN[0]],
      [30, BREATH_IN[1]],
      [40, 'Follow the ring: in for four, out for six.'],
      [70, 'Think of one thing from today that went fine.'],
      [95, 'It doesn’t have to be big.'],
      [120, 'Now think of one thing you can leave for tomorrow.'],
      [145, 'Put it down. It will keep.'],
      [175, 'Let your shoulders fall.'],
      [200, BREATH_IN[2]],
      [210, BREATH_IN[3]],
      [240, 'Today is done. You moved, you did enough.'],
      [270, 'A few more slow breaths.'],
      [292, 'Good night.'],
    ],
  },
  {
    id: 'scan',
    kind: 'wind',
    title: 'Body scan',
    sub: 'Head to toe, letting go as you go',
    minutes: 10,
    ring: false,
    lines: (name) => [
      [3, `Lie down if you can. ${name} has already flopped down beside you.`],
      [15, 'Close your eyes.'],
      [25, BREATH_IN[0]],
      [35, BREATH_IN[1]],
      ...scan(DOWN, 55, 520),
      [545, 'Now your whole body at once, heavy and still.'],
      [570, 'Stay here as long as you like.'],
      [595, 'Good night.'],
    ],
  },
  {
    id: 'after',
    kind: 'wind',
    title: 'After your workout',
    sub: 'Loosen what you used today',
    minutes: 8,
    ring: true,
    lines: (name) => [
      [3, `You put the work in today. ${name} is proud of you.`],
      [14, 'Lie on your back. Let your legs go loose.'],
      [26, BREATH_IN[0]],
      [34, BREATH_IN[1]],
      ...spread(50, 430, [
        'Feel the muscles you used today. They’re warm, and they’re done.',
        'Breathe into your legs. Let them feel heavy.',
        'Your calves: soft.',
        'The backs of your thighs: let them sink.',
        'The front of your thighs: nothing to hold.',
        'Your hips: let them open a little.',
        'Your lower back: let it settle into the floor.',
        'Your shoulders and arms: loose, heavy.',
        'Every breath out, a little more goes.',
        'Recovery happens now, while you rest.',
        'Nothing to do but breathe.',
      ]),
      [455, 'Stay as long as you like.'],
      [475, 'Good night.'],
    ],
  },
  {
    id: 'scan_sleep',
    kind: 'sleep',
    title: 'Body scan to sleep',
    sub: 'Toe to head, slower each time',
    minutes: 20,
    ring: false,
    lines: (name) => [
      [3, `Lights off. Lie down. ${name} is curled up at the foot of the bed.`],
      [18, 'Let the phone go. You don’t need to look at it again.'],
      [35, BREATH_IN[0]],
      [47, BREATH_IN[1]],
      [60, BREATH_IN[2]],
      [72, BREATH_IN[3]],
      ...scan([...DOWN].reverse(), 100, 760),
      ...spread(800, 1150, [
        'Your whole body, heavy, sinking.',
        'If a thought comes, let it pass, like a car going by outside.',
        'Back to your breath.',
        'Slower.',
        'Heavier.',
        'Nothing to do now.',
      ]),
      [1190, 'Sleep well.'],
    ],
  },
  {
    id: 'night_walk',
    kind: 'sleep',
    title: 'The night walk',
    sub: 'A slow walk round the block with your hound',
    minutes: 30,
    ring: false,
    lines: (name) => [
      [3, `Lie down and close your eyes. ${name} has the leash in its mouth. One last walk.`],
      [20, BREATH_IN[0]],
      [32, BREATH_IN[1]],
      ...spread(60, 1700, [
        'You open the front door. The air outside is cool.',
        'The street is quiet. Only a few windows are still lit.',
        `${name} pads beside you, slow, not pulling at all.`,
        'Your steps are soft on the sidewalk.',
        'A streetlight hums. Moths circle it.',
        `${name} stops to sniff the grass. You wait. No hurry.`,
        'Breathe in the night air.',
        'You turn the corner. The houses are dark here.',
        'Somewhere a long way off, a dog barks once, and stops.',
        `${name} looks up at you, then walks on.`,
        'Your legs feel heavy now, in a good way.',
        'The moon is low over the rooftops.',
        'You walk past the park. The swings are still.',
        'The grass is wet. It smells green.',
        `${name} yawns, a big wide yawn.`,
        'You yawn too.',
        'Every step is slower than the one before.',
        'Round the last corner, your door is ahead.',
        'The porch light is on.',
        `${name} sits on the mat and waits for you.`,
        'Inside, it’s warm and dark.',
        `${name} turns three times and curls up.`,
        'You lie down too.',
        'Heavy. Warm. Still.',
        'Nowhere else to be.',
      ]),
      [1760, 'Sleep well.'],
    ],
  },
  {
    id: 'sound',
    kind: 'sleep',
    title: 'Just sound',
    sub: 'Rain, crickets or a fire, on a timer',
    minutes: 0,
    ring: false,
    lines: () => [],
  },
];

export const sessionOf = (id: string) => SESSIONS.find((s) => s.id === id) ?? SESSIONS[0];

// "After your workout" says what it's for: the day's last workout's sport.
export function afterTitle(sport: 'run' | 'ride' | 'lift' | null): string {
  return sport === 'run' ? 'Legs after a run' : sport === 'ride' ? 'Legs after a ride' : sport === 'lift' ? 'After lifting' : 'After your workout';
}

// Seconds the whole session plays: the voice, then the sound's timer.
export function plannedSeconds(s: StillSession, timerMin: number): number {
  return Math.max(60, s.minutes * 60 + timerMin * 60);
}

// After 8 PM, Be still opens first on Start a session (S1).
export function isEvening(d = new Date()): boolean {
  const h = d.getHours();
  return h >= 20 || h < 4;
}

export function sessionName(id: string): string {
  return id === 'after' ? 'After your workout' : sessionOf(id).title;
}
