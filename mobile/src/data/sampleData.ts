import { AMBER, GREEN, TINT_A, TINT_N } from '../theme/tokens';

// Static content that isn't sourced from HealthKit/Health Connect — the
// social layer (challenges, friends, invites) needs a real backend, which
// is out of scope here; this is the same sample data the original
// prototype shipped with, so the UI has something real-looking to render.

export type PlatformName = 'Apple Health' | 'Health Connect';

export interface Friend {
  name: string;
  initials: string;
  platform: PlatformName;
  tint: string;
  sync: string;
  syncColor: string;
  sub: string;
}

export const FRIENDS: Friend[] = [
  { name: 'Marcus R.', initials: 'MR', platform: 'Apple Health', tint: TINT_N, sync: 'Synced 22m ago', syncColor: GREEN, sub: 'Your hunter · 4 challenges together' },
  { name: 'Dana K.', initials: 'DK', platform: 'Health Connect', tint: TINT_A, sync: 'Synced 1h ago', syncColor: GREEN, sub: 'Joined in January' },
  { name: 'Priya S.', initials: 'PS', platform: 'Apple Health', tint: TINT_N, sync: 'Synced 8m ago', syncColor: GREEN, sub: 'Sent you an invite' },
  { name: 'Theo A.', initials: 'TA', platform: 'Health Connect', tint: TINT_A, sync: 'Stale · 2 days', syncColor: AMBER, sub: 'Pixel 8 · reconnect needed' },
  { name: 'Sam O.', initials: 'SO', platform: 'Apple Health', tint: TINT_N, sync: 'Synced 34m ago', syncColor: GREEN, sub: 'Longest streak: 41 days' },
];

export interface RaceRow {
  rank: number;
  name: string;
  initials: string;
  tint: string;
  platform: PlatformName;
  steps: string;
  pct: number;
  bar: string;
  highlight?: boolean;
}

export const RACE_BOARD: RaceRow[] = [
  { rank: 1, name: 'Priya S.', initials: 'PS', tint: TINT_N, platform: 'Apple Health', steps: '64,102', pct: 100, bar: '#b5abfc' },
  { rank: 2, name: 'You', initials: 'JL', tint: TINT_A, platform: 'Apple Health', steps: '58,910', pct: 92, bar: '#9184d9', highlight: true },
  { rank: 3, name: 'Dana K.', initials: 'DK', tint: TINT_A, platform: 'Health Connect', steps: '52,447', pct: 82, bar: '#796cbf' },
  { rank: 4, name: 'Theo A.', initials: 'TA', tint: TINT_A, platform: 'Health Connect', steps: '41,208', pct: 64, bar: AMBER },
];

export interface TallyRow {
  label: string;
  meta: string;
  dist: string;
  tint: string;
  iconKind: 'run' | 'walk' | 'blocked' | 'dog';
}

export const TALLY: TallyRow[] = [
  { label: 'Marcus · evening run', meta: 'Yesterday 6:40pm · Health Connect', dist: '6.1 mi', tint: TINT_N, iconKind: 'run' },
  { label: 'You · lunch walk', meta: 'Yesterday 12:20pm · Apple Health', dist: '2.4 mi', tint: TINT_A, iconKind: 'walk' },
  { label: 'Marcus · treadmill run', meta: 'Sunday 7:10am · not counted, no GPS', dist: '—', tint: '#3a2f1c', iconKind: 'blocked' },
  { label: 'You · trail run', meta: 'Sunday 8:02am · Apple Health', dist: '7.8 mi', tint: TINT_A, iconKind: 'run' },
  { label: 'Marcus · dog walk', meta: 'Saturday 6:15pm · Health Connect', dist: '3.2 mi', tint: TINT_N, iconKind: 'dog' },
];

export type ChallengeKind =
  | 'hunt'
  | 'steps'
  | 'streak'
  | 'distance'
  | 'tag'
  | 'bingo'
  | 'tictacgo'
  | 'seventyfive'
  | 'journey'
  | 'checklist'
  | 'houndopoly'
  | 'rally'
  | 'soccer'
  | 'cricket'
  | 'baseball'
  | 'hoops'
  | 'horse'
  | 'golf'
  | 'doors'
  | 'packs'
  | 'derby'
  | 'shootout'
  | 'football'
  | 'bowling'
  | 'ramproll'
  | 'puttputt'
  | 'pinball'
  | 'range'
  | 'breakaway'
  | 'nets'
  | 'threept'
  | 'dunk'
  | 'craps'
  | 'bout'
  | 'titlebout'
  | 'roulette'
  | 'chess'
  | 'slots'
  | 'longshot'
  | 'bullseye';

export interface ChallengeCard {
  id: string;
  // Counts Move points (0289).
  countsMove?: boolean;
  name: string;
  kind: ChallengeKind;
  kindLabel: string;
  sub: string;
  stat: string;
  statLabel: string;
  tint: string;
  iconColor: string;
  people: { initials: string; tint: string }[];
  // 'hunt' opens the static Hunt screen (the one hardcoded demo
  // storyline); 'detail' opens the generic ChallengeDetailScreen for a
  // real, Supabase-backed challenge (see src/challenges/present.ts) —
  // only real cards ever use it, since sample cards have no matching row
  // to fetch; 'challenges' means "not tappable" (the other sample cards).
  target: 'hunt' | 'challenges' | 'detail';
  // Only ever set (by toChallengeCard) on a real card — true once a
  // challenge's scheduled end has passed, or, for a hunt, once its
  // Hunted has been caught early (see withHuntCatches). Sample cards
  // leave this unset; ChallengesScreen's hardcoded "Finished" row is
  // separate, static JSX, not one of these.
  finished?: boolean;
  // Only ever set (by toChallengeCard), and only nonzero, for a hunt
  // whose head start hasn't run out yet (src/challenges/board.ts's
  // headStartDaysLeft) — ChallengesScreen's active-row badge is the only
  // thing that reads this. Unset/0 for every other kind, a hunt with no
  // head start, or one whose head start has already elapsed.
  headStartDaysLeft?: number;
}

export const CHALLENGES: ChallengeCard[] = [
  {
    id: 'hunt-1',
    name: 'The Chase: Jordan vs Marcus',
    kind: 'hunt',
    kindLabel: 'Chase',
    sub: 'Day 9 of 21 · GPS distance from runs and walks',
    stat: '7.4 mi',
    statLabel: 'your lead',
    tint: TINT_A,
    iconColor: '#f5f4ff',
    people: [{ initials: 'JL', tint: TINT_A }, { initials: 'MR', tint: TINT_N }],
    target: 'hunt',
  },
  {
    id: 'steps-1',
    name: 'March Step Race',
    kind: 'steps',
    kindLabel: 'Step Race',
    sub: '4 days left · 5 friends across iPhone and Android',
    stat: '2nd',
    statLabel: 'of 5 · 58,910 steps',
    tint: TINT_N,
    iconColor: '#e9e9ed',
    people: [
      { initials: 'PS', tint: TINT_N },
      { initials: 'JL', tint: TINT_A },
      { initials: 'DK', tint: TINT_A },
      { initials: 'TA', tint: TINT_N },
    ],
    target: 'challenges',
  },
  {
    id: 'streak-1',
    name: '10k A Day',
    kind: 'streak',
    kindLabel: 'Daily Streak',
    sub: 'Alive · 3 of 6 still in',
    stat: '17 days',
    statLabel: 'current streak',
    tint: TINT_N,
    iconColor: AMBER,
    people: [
      { initials: 'JL', tint: TINT_A },
      { initials: 'SO', tint: TINT_N },
      { initials: 'DK', tint: TINT_A },
    ],
    target: 'challenges',
  },
];

export const CHALLENGE_TYPES: {
  id: ChallengeKind;
  name: string;
  desc: string;
  tint: string;
  iconColor: string;
}[] = [
  { id: 'hunt', name: 'Chase', desc: 'One runner gets a head start. The other has to catch them on logged miles before time runs out.', tint: TINT_A, iconColor: '#f5f4ff' },
  { id: 'tag', name: 'Game of Tag', desc: 'One hound is IT each day. Stay ahead of IT by your head start or get tagged. Tags score, getting away scores, being IT doesn’t.', tint: '#6b4f1f', iconColor: '#fbe8c9' },
  { id: 'steps', name: 'Step Race', desc: 'Most steps during the challenge. Everyone against everyone.', tint: TINT_N, iconColor: '#e9e9ed' },
  { id: 'distance', name: 'Group Distance Target', desc: 'Add every mile the group covers toward one shared target.', tint: TINT_N, iconColor: '#e9e9ed' },
  { id: 'streak', name: 'Daily Streak', desc: 'Hit a daily goal every day. One miss and you are out.', tint: TINT_N, iconColor: '#e9e9ed' },
  { id: 'bingo', name: 'Bingo', desc: 'Real bingo on a card of steps, workouts and goals. First to finish a row, column or diagonal wins, and play goes on for the full card.', tint: '#1f6b4f', iconColor: '#c9fbe8' },
  { id: 'tictacgo', name: 'Tic-Tac-Go', desc: 'Two players, one board. Hit a square’s goal to claim it, then it’s their move. Three in a row wins.', tint: '#6b1f4f', iconColor: '#fbc9e8' },
  { id: 'seventyfive', name: '75 Day Challenge', desc: 'A daily checklist — two workouts (one outdoors), a diet, water, reading, and a progress photo. Miss a day and your streak resets, but you keep going the whole way.', tint: '#1f4f6b', iconColor: '#c9e8fb' },
  { id: 'checklist', name: 'Accountability', desc: 'Your daily checklist, kept with friends: a workout, your steps, a quiet minute, and anything you type in. Add one line of your own. Tick everything or the day doesn’t count; a miss resets your streak, but you keep going.', tint: '#4f1f6b', iconColor: '#e8c9fb' },
  {
    id: 'houndopoly',
    name: 'Hound’opoly',
    desc: 'A property board game played with your steps. Each day’s steps pick your dice, the roll happens overnight, and you buy the parks and trails you land on. Rent, Fetch! cards, the Dog House. Richest when time runs out wins.',
    tint: '#3f2a1f',
    iconColor: '#fbe3c9',
  },
  {
    id: 'rally',
    name: 'Rally',
    desc: 'Badminton on your steps. The shuttle is on one side with a step target and a deadline: walk the target to return it, and it crosses back a little bigger. Miss and your opponent scores. Games to 21, best of three.',
    tint: '#1f5a6b',
    iconColor: '#c9f0fb',
  },
  {
    id: 'soccer',
    name: 'Soccer',
    desc: 'A match on everyone’s steps, a day at a time. Forwards’ steps take the shots, defenders’ steps make them miss, the keeper’s steps make the saves. Teams of one to nine, friends or bots. Most goals after the last day wins.',
    tint: '#1f6b3a',
    iconColor: '#c9fbd9',
  },
  {
    id: 'cricket',
    name: 'Cricket',
    desc: 'A limited-overs match on everyone’s steps, one over a day. Each ball is the batter’s steps against the bowler’s: out-walk them for boundaries, fall behind and wickets fall. Then the sides swap and chase. Teams of one to nine, friends or bots.',
    tint: '#5a3f1f',
    iconColor: '#f3e2c4',
  },
  {
    id: 'baseball',
    name: 'Baseball',
    desc: 'A game on everyone’s steps, one inning a day. Each at-bat is the batter’s steps against the pitcher’s, then the fielder’s and the catcher’s. Aim left, center or right, and big step days clear the fence. Teams of one to nine, friends or bots.',
    tint: '#1f3f6b',
    iconColor: '#d6e6fb',
  },
  {
    id: 'hoops',
    name: 'Hoops',
    desc: 'Basketball on everyone’s steps, a quarter a day. Your steps take the shots: pick a drive, a mid-range or a three, and out-walk whoever’s guarding you to make them fall. Vote on your team’s defense. Teams of one to nine, friends or bots.',
    tint: '#6b3a1f',
    iconColor: '#fbdcc4',
  },
  {
    id: 'horse',
    name: 'H-O-R-S-E',
    desc: 'One on one. Whoever’s setting picks a shot, from a 6,000-step layup to a 15,000-step half-court heave. Make it and the other has to match it, or take a letter. Miss and they set the next one. Spell H-O-R-S-E and you’re out.',
    tint: '#5a2f1f',
    iconColor: '#fbd0b8',
  },
  {
    id: 'golf',
    name: 'Golf',
    desc: 'Nine or eighteen holes, and you take every shot. Your steps bank yards and your workouts bank power. Pull back to aim, the caddie picks the club, and tap Hit as the marker crosses the middle. Every shot spends what it used. Stroke play, Skins or Match play.',
    tint: '#1f5a34',
    iconColor: '#cdf0d6',
  },
  // Global only (0172_doors.sql): published from Admin, never in "Pick
  // the game", so it's in no group below.
  {
    id: 'doors',
    name: 'Daily Doors',
    desc: 'A calendar of doors, one a day. Open today’s door to see today’s task: steps, a workout, water, your goals, a treat for your hound, a walk or a cheer. Do it by midnight for more points. Miss a day and the door stays shut.',
    tint: '#6b2f2a',
    iconColor: '#f3d27a',
  },
  // Global only (0174_pack_wars.sql), like Daily Doors.
  {
    id: 'packs',
    name: 'Pack Wars',
    desc: 'Four packs, one neighborhood map. Each day, vote where your pack marches; only members who vote add their steps. Overnight, the strongest pack takes the ground it marched on. Most ground at the end wins.',
    tint: '#2f3f5a',
    iconColor: '#c9d5e8',
  },
  // Global only (0211_derby.sql), like Daily Doors.
  {
    id: 'derby',
    name: 'Home Run Derby',
    desc: 'Everyone steps up to the plate for a week. Your steps buy the swings, one every 1,000, up to 20 a day. Every pitch is a meatball: time it right and it’s gone. Steps and workouts add distance; 475 feet is a Moonshot and counts as two. Watch for the golden ball. Most home runs wins.',
    tint: '#1f4a5a',
    iconColor: '#cfe8f0',
  },
  // One on one (0225_bout.sql).
  {
    id: 'bout',
    name: 'Hound Bout',
    desc: 'Boxing, one on one, a round a day. Every 1,500 steps is an action, up to 10: throw an exchange, tapping the openings on their hound as they light up (face jab, side of the head hook, chin uppercut), or face their combination, moving the right way as each punch comes. Slip tight and counter for a star; a star buys a Star punch. Rounds are scored 10-9 the next morning; a combination that lands three with two power punches is a knockdown, three knockdowns a KO.',
    tint: '#5a2f2f',
    iconColor: '#f0d0c8',
  },
  // Global only (0221_shootout.sql), like the Derby.
  {
    id: 'shootout',
    name: 'Hound Shootout',
    desc: 'Everyone steps up to the penalty spot for a week. Your steps buy the kicks, one every 1,000, up to 20 a day. Aim at one of six spots, then stop the power meter in the green. The top corners count 2. The keeper learns your habits, and a strength workout puts pace on your kicks. Most goals wins.',
    tint: '#1f5a3a',
    iconColor: '#cdebd6',
  },
  // Global only (0298_football.sql): Punt, Pass & Kick with Breakaway.
  {
    id: 'football',
    name: 'Punt, Pass & Kick',
    desc: 'Football for everyone for a week. Every day: three tries each at a punt, a pass and a field goal (stop the meter twice, power then aim), and Breakaway runs: your hound returns a kickoff through tacklers while you juke, spin and stiff-arm. Each event’s best counts. Steps (or Move points) buy extra tries and the run’s juice, and a touchdown earns one more try. Most points wins.',
    tint: '#2f5a2a',
    iconColor: '#d6f0c8',
  },
  // Global only (0313_kennel_lanes.sql): bowling, a game a day.
  {
    id: 'bowling',
    name: 'Kennel Lanes',
    desc: 'Bowling for everyone for a week: a game of 10 frames every day. Drag your hound to your spot, then swipe up to roll: the way you swipe is the line, how fast is the speed, and a curve is the hook (or use the meters). The server knocks the pins down like the real thing. Move points open the frames, 3 to start and one every 1,000, and strength or cardio Move points give you the heavy ball or a steady hand. Each day’s game counts (or the best few). Most pins wins.',
    tint: '#3a2f7a',
    iconColor: '#d9d4ff',
  },
  // An arcade lane, a ring target (0314_ramp_roll.sql): a Global, and since
  // 0345 anyone's game (friends, solo or community; Paw Coins in a Global only).
  {
    id: 'ramproll',
    name: 'Ramp Roll',
    desc: 'An arcade lane: flick the ball up the ramp, over the hop and into the rings, 10 to 50, or a 100 pocket in the top corners (in 3D on Hound 1.3.0). Nine balls a game; one game a day is free, and every 1,500 Move points opens another, up to 3. Your best game each day counts. Cardio Move points earn a hot ball (double points) and strength a big ball. In a Global, every ball pays Paw Coins for the Prize Counter.',
    tint: '#2c1f5c',
    iconColor: '#ffd24a',
  },
  // Global only (0331_putt_putt.sql): 18 holes of mini golf in 3D.
  {
    id: 'puttputt',
    name: 'Putt-Putt',
    desc: 'Mini golf for everyone, in 3D: 18 holes in six themes of three (the Backyard, the Park, the Beach, Snow, the Farm and the Kennel at night), par 51, played in order. Aim, set the power and putt round the windmill, through the tunnels and past the water. The first hole each day is free and every 2,000 Move points opens another, up to 3 a day (or as many as your Move points open, when the game is Unlimited). 6 is the most on a hole. Lowest to par wins; at the end every hole you haven’t finished counts 6. Needs Hound 1.3.0.',
    tint: '#1f5a3a',
    iconColor: '#bff0c8',
  },
  // A pinball table in 3D (0353_pinball.sql): a Global, or anyone's game.
  {
    id: 'pinball',
    name: 'Hound Pinball',
    desc: 'A pinball table in 3D: hold Launch to fire, touch the left or right half to flip. Spell H-O-U-N-D up top for multiball, take the Fetch ramp three times to light the Jackpot, and drop the bones for a bonus. Three balls a day are free and every 1,500 Move points adds another, up to 7. Cardio Move points give a Ball save and strength Move points nudges. Each day counts your best ball (or all of them, as the game is made). New table looks for Bones in the shop. Needs Hound 1.3.0.',
    tint: '#1b1d3a',
    iconColor: '#ffb36b',
  },
  // A target driving range (0365_hound_range.sql): a Global, or anyone's game.
  {
    id: 'range',
    name: 'Hound Range',
    desc: 'A target driving range, in 3D on Hound 1.3.0. It plays like Golf: pull down on the range for distance and sideways to aim, the caddie picks the club, then Swing and Hit in the middle. Seven targets from 25 to 200 yards, bullseye ×3. A new game each day, the same for everyone: Target Points, Around the Range, Closest to the Lit Target or Long Bomb. 6 balls a day are free and every 1,500 Move points adds 2 more, up to 18; strength Move points give Power and cardio Steady. Open a bay and up to 4 friends are ranked together.',
    tint: '#1f5a3a',
    iconColor: '#c8f0d4',
  },
  // Global only (0334_breakaway.sql): Punt, Pass & Kick's kickoff return on its own.
  {
    id: 'breakaway',
    name: 'Breakaway',
    desc: 'Run back the kickoff through a field of tacklers. Juke, spin and stiff-arm your way up the field, hurdle the divers, follow your blockers, pitch it to your trailer and grab water bottles for more juice. Two runs a day are free and every 5,000 Move points opens another, up to 4; cardio Move points add spins and strength Move points stiff-arms. Each day counts its best run (yards, +20 a touchdown), and the most over the days wins.',
    tint: '#1f4a2a',
    iconColor: '#e4f6c8',
  },
  // Global only (0375_cricket_nets.sql): learn cricket an over a day.
  {
    id: 'nets',
    name: 'Cricket Nets',
    desc: 'Learn cricket an over a day, in the nets. Each day starts with a short lesson (the stumps, fours and sixes, reading the length, spin, how you’re out), then you face your over: 6 balls, tap the ball as it reaches your bat. The last-but-one day you bowl, and the last is the super over, worth double. One over a day is free and every 2,500 Move points opens another, up to 3. Each day counts its best over, and the most over the days wins.',
    tint: '#1f5a34',
    iconColor: '#d8f5c8',
  },
  // Global first (0382_threept_contest.sql): the 3-point shootout.
  {
    id: 'threept',
    name: '3-Point Contest',
    desc: 'Five racks round the three-point line, five balls each, 60 seconds on the clock. The last ball on each rack is a money ball worth 2, and you pick one money rack where every ball is. Shoot with the meter or flick up the court. One round a day is free and every 1,500 Move points opens another, up to 3; strength Move points give you a Hot hand (a wider green) and cardio Fresh legs (+5 seconds). Each day counts its best round, and the most over the days wins.',
    tint: '#5a2f12',
    iconColor: '#ffd2a8',
  },
  // A Global or anyone's game (0384_dunk_contest.sql): the dunk contest.
  {
    id: 'dunk',
    name: 'Hound Dunk',
    desc: 'A dunk contest in 3D on Hound 1.3.0. Pick a dunk, swipe up as the ring closes to jump, then swipe each arrow on its beat in the air: tomahawks, windmills, 360s and one from the free-throw line. Five judges score it. Three dunks a round, the best two count; your best round each day adds up, and Move points open more rounds.',
    tint: '#3a1d5c',
    iconColor: '#e2c8ff',
  },
  // A Global or just you (0417_hound_craps.sql): craps in 3D.
  {
    id: 'craps',
    name: 'Hound Craps',
    desc: 'Craps in 3D on Hound 1.3.0. A stack of chips to start and Move points add more: bet the Pass Line, back it with Odds, flick the dice down the table. Your first game is Pass and Odds, and each new Craps game opens more of the table, or turn on Any bet. Chips fresh each day or one bankroll all week. Chips only: nothing here takes Bones or money.',
    tint: '#123b2a',
    iconColor: '#bff0d2',
  },
  // Global only (0227_titlebout.sql): a Global Hound Bout for the belt.
  {
    id: 'titlebout',
    name: 'Title Bout',
    desc: 'A week of Hound Bout for everyone, with a belt at the end. Five days on the ladder: a new opponent every day, matched by your place, one round each (a KO win 3, a win on points 2, a draw 1). Then the top two fight two rounds for the belt, and everyone picks who takes it. The champion’s hound wears the belt.',
    tint: '#5a4a1f',
    iconColor: '#f0dca0',
  },
  // One on one, with a friend or the Hound bot (0238).
  {
    id: 'chess',
    name: 'Hound Chess',
    desc: 'Real chess, one on one with a friend or the Hound bot, played with hounds: puppy pawns, leaping knights, doghouse rooks, a crowned queen and king. Your steps free your pieces: knights and bishops at 2,500, rooks at 5,000, the queen at 7,500 or after a 20-minute workout (today’s or yesterday’s, whichever is more). In check, everything’s free. 24 hours a move. Plus a mate-in-one puzzle every day once you reach 5,000 steps.',
    tint: '#3a3226',
    iconColor: '#ecdcb8',
  },
  // A group or packs (0242).
  {
    id: 'slots',
    name: 'Paw Slots',
    desc: 'A slot machine played on your steps: every 500 steps is a spin, up to 20 a day, plus 2 for a 20-minute workout. Play 1, 3 or 5 lines and bet up to ×5 a line for Paw Coins: three Golden Hounds pays 250, and the Collar is wild and doubles a win. Out of spins? Trade Paw Coins for more. Solo or in packs, and the prize pool (2,500 Bones with 11 or more hounds) is paid by place when it ends.',
    tint: '#3a2f14',
    iconColor: '#f0c24a',
  },
  // Solo or a group, kids too (0249).
  {
    id: 'bullseye',
    name: 'Bullseye',
    desc: 'Archery for everyone, played on your steps: every 1,500 steps is a round of 3 arrows, up to 6 a day. Hold to pull back the string, aim into the wind and let go when you’re steady; then watch the arrow fly all the way in, in slow motion. Round targets from 18 to 90 m, worth more the farther they are (a 9 at 70 m is 36), a flag at 150 m to lob arrows at, Robin Hoods, a gold balloon that pays Bones, Balloon days and Moon days. Most points wins the pool.',
    tint: '#2f4a2a',
    iconColor: '#ffd23f',
  },
  // Solo or a group (0247).
  {
    id: 'longshot',
    name: 'Long Shot',
    desc: 'Steel plates from 300 to 3,000 yards, played on your steps: every 1,000 steps is a round, up to 15 a day, and every 20 minutes of workouts adds one (up to 5 more). Read the wind flags, hold off on the reticle and fire in the breath’s pause; the server flies every round for real (drop, wind drift, the rifle and barrel you pick). Center hits double, the day’s first hit adds 2, the gold plate pays Bones to the first to ring it, and Moon days have ⅙ gravity. Most points wins the pool.',
    tint: '#3b3322',
    iconColor: '#f0c27a',
  },
  // Solo, one on one or a group (0236).
  {
    id: 'roulette',
    name: 'Hound Roulette',
    desc: 'Pick your stake (Safe, Bold or All in), then spin: the wheel tells you exactly what to do today, sized to you. Steps, a workout, water, your goals, a hound walk, cheering friends, or a Free Day. Do it and the points ride; bank them before you spin, or let them ride for a bigger multiplier. Miss and the ride is gone. Raid a friend riding high, or call them out to a Duel for your points. Most banked wins the Lucky Bandana, and every banked point is a Bone.',
    tint: '#4a2f5a',
    iconColor: '#e8d0f0',
  },
  { id: 'journey', name: 'Journey', desc: 'Everyone walks the same famous course from the same start — Windy City 26.2, Route 66, the Appalachian Trail. Your walks, runs and hikes move you along the map. First to the end wins; if nobody gets there, furthest along does.', tint: '#2f5a3f', iconColor: '#cdebd6' },
];

// Walk order for "Pick the game" (step 1 of CreateScreen's wizard) —
// previously grouped by play structure (chase-and-evade, leaderboard,
// etc.), but that grouping couldn't express a single deliberate ordering
// once Bones-gating (below) made "always available vs. earned" the more
// important distinction: the six core kinds up front, in this exact
// order, then the two currently-gated kinds after. A single, unlabeled
// group — see CreateScreen's own render, which skips the group-label row
// entirely when there's only one. Every id here must exist in
// CHALLENGE_TYPES — CreateScreen renders by walking this list, not
// CHALLENGE_TYPES directly, so a kind left out here would silently never
// appear in the picker at all.
//
// Nov 2026 (Steve's pick): four groups by how you play, each with a line
// under its label and a jump chip at the top of the list; "With your
// group" splits into its races and its games. Every kind sits in exactly
// one group (H-O-R-S-E is 1 on 1 too, but it's under Play it yourself,
// with a "1 on 1" tag on its card).
export type ChallengeGroupId = 'play' | 'one' | 'group' | 'own';
export const CHALLENGE_GROUPS: {
  id: ChallengeGroupId;
  label: string;
  // The jump chip's label.
  chip: string;
  sub: string;
  sections: { title?: string; kinds: ChallengeKind[] }[];
}[] = [
  { id: 'play', label: 'Play it yourself', chip: 'Play it yourself', sub: 'Your steps earn the shots. You aim, time it and let it go.', sections: [{ kinds: ['golf', 'puttputt', 'range', 'dunk', 'craps', 'ramproll', 'pinball', 'hoops', 'baseball', 'horse'] }] },
  { id: 'one', label: 'One on one', chip: '1 on 1', sub: 'You against one friend, turn by turn.', sections: [{ kinds: ['chess', 'tictacgo', 'rally', 'bout', 'pinball'] }] },
  {
    id: 'group',
    label: 'With your group',
    chip: 'Group',
    sub: 'Friends, family or your club, all at once.',
    sections: [
      { title: 'Races', kinds: ['steps', 'distance', 'journey'] },
      { title: 'Games and team sports', kinds: ['roulette', 'slots', 'bullseye', 'longshot', 'hunt', 'tag', 'bingo', 'houndopoly', 'soccer', 'cricket', 'packs'] },
    ],
  },
  { id: 'own', label: 'On your own', chip: 'On your own', sub: 'Keep yourself honest. Friends can watch and cheer.', sections: [{ kinds: ['streak', 'seventyfive', 'checklist'] }] },
];

// The small tags on each card in "Pick the game": who plays, and how.
export type GameTagTone = 'you' | 'one' | 'team' | 'group' | 'solo';
export const GAME_TAGS: Partial<Record<ChallengeKind, { text: string; tone: GameTagTone }[]>> = {
  golf: [{ text: 'You take every shot', tone: 'you' }, { text: 'Just you or any group', tone: 'group' }],
  hoops: [{ text: 'You shoot', tone: 'you' }, { text: 'Teams of 1–9', tone: 'team' }],
  baseball: [{ text: 'You bat', tone: 'you' }, { text: 'Teams of 1–9', tone: 'team' }],
  horse: [{ text: 'Call your shot', tone: 'you' }, { text: '1 on 1', tone: 'one' }],
  tictacgo: [{ text: '1 on 1', tone: 'one' }],
  rally: [{ text: '1 on 1', tone: 'one' }],
  steps: [{ text: 'Any group', tone: 'group' }],
  distance: [{ text: 'Any group', tone: 'group' }, { text: 'Together', tone: 'solo' }],
  journey: [{ text: 'Any group', tone: 'group' }],
  hunt: [{ text: 'Any group', tone: 'group' }],
  tag: [{ text: 'Any group', tone: 'group' }],
  bingo: [{ text: 'Any group', tone: 'group' }],
  houndopoly: [{ text: 'Any group', tone: 'group' }],
  roulette: [{ text: 'A task a day', tone: 'you' }, { text: 'Solo, 1 on 1 or a group', tone: 'group' }],
  chess: [{ text: 'You move every piece', tone: 'you' }, { text: 'A friend or the bot', tone: 'one' }],
  slots: [{ text: 'Spins from steps', tone: 'you' }, { text: 'Solo or packs', tone: 'team' }],
  longshot: [{ text: 'You take every shot', tone: 'you' }, { text: 'Any group', tone: 'group' }],
  bullseye: [{ text: 'You shoot every arrow', tone: 'you' }, { text: 'Families too', tone: 'group' }],
  soccer: [{ text: 'Teams of 1–9', tone: 'team' }],
  cricket: [{ text: 'Teams of 1–9', tone: 'team' }],
  packs: [{ text: 'Four packs', tone: 'team' }],
  streak: [{ text: 'Just you or a group', tone: 'solo' }],
  seventyfive: [{ text: 'Just you', tone: 'solo' }],
  checklist: [{ text: 'Just you or with friends', tone: 'solo' }],
};

export interface DataSource {
  name: string;
  tint: string;
  status: string;
  statusColor: string;
  scope: string;
  action: string;
}

export const SOURCES: DataSource[] = [
  { name: 'Apple Health', tint: TINT_N, status: 'Synced 4 minutes ago', statusColor: GREEN, scope: 'Steps, workouts, HR, weight', action: 'Manage' },
  { name: 'Health Connect', tint: TINT_A, status: 'Last sync 2 days ago — background access paused', statusColor: AMBER, scope: 'Steps, workouts, distance', action: 'Reconnect' },
];
