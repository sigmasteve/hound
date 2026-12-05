# App Store listing: Hound: Fitness with Friends

The text for App Store Connect, kept here so it is versioned and can be
pushed with `asc.py` (needs the App Store Connect API key in the
environment: `ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_PRIVATE_KEY`). Lengths
are Apple's limits; `asc.py --check` verifies them.

## App information (whole app)

- **Name** (30): `Hound: Fitness with Friends`
- **Subtitle** (30): `Step races, games & trash talk`
- **Primary category:** Health & Fitness · **Secondary:** Social Networking
- **Privacy policy URL:** https://houndchallenge.net/privacy
- **Support URL:** https://houndchallenge.net
- **Marketing URL:** https://houndchallenge.net
- **Age rating:** fill the questionnaire with *Unrestricted Web Access: No*,
  *User-generated content: Yes* (trash-talk wall, with report and mute),
  *In-app purchases: Yes*. Everything else No. Expect 12+ or 13+ from the
  UGC answer; Hound's own terms require 13+.

## Version information

### Promotional text (170, can change without a new version)

New in 1.3.0: take your hound for a walk. Record walks, runs, hikes and rides with your hound on the map, count reps with the camera, and fast from your wrist.

### Description (4,000)

Hound turns your steps and workouts into games with your friends and your
club. Your steps and workouts come in from Apple Health automatically, so
there is nothing to log: just move, and your hound cheers you on.

YOUR DAY, IN THREE RINGS
Steps, Fasting and Move side by side at the top of Today. Move points
count every kind of movement: steps plus your workouts, rides and lifting,
so walkers, riders and lifters all play on the same board.

TAKE YOUR HOUND FOR A WALK
Start a walk, run, hike or ride from Hound and your hound walks the map
with you. The route is saved with your miles, pace and steps, ready to
share, and saved to Apple Health too if you like.

COUNT YOUR REPS
Squats, push-ups, sit-ups, lunges, curls and more: the camera or your
phone's motion counts them for you, toward your weekly strength goal.
Nothing from the camera is kept.

INTERMITTENT FASTING
Pick a plan, start a fast and watch the clock and its stages. Keep a
streak, fast with friends, and start or end a fast from Apple Watch.

PICK YOUR GAME
More than thirty ways to compete, all on real steps, miles and workouts.
• Step Race, Chase and Game of Tag: out-walk everyone, catch the runner, or
  don't get tagged.
• Journey: walk a famous course with your own miles, from the Golden Gate
  Bridge to Route 66, with a postcard at every stop.
• Soccer, Cricket, Baseball, Hoops and Punt, Pass & Kick: a match on
  everyone's steps, a day at a time. Teams of 1 to 9, with friends or bots.
• Kennel Lanes bowling, Ramp Roll, H-O-R-S-E, Long Shot and Bullseye: swipe,
  aim and shoot, with more turns the more you move.
• Hound Chess, Tic-Tac-Go, Bingo, Rally and Hound'opoly: board games on
  your steps.
• Daily Streak, Group Distance Target, 75 Day Challenge and
  Accountability: habits, kept together.

PACK ACTIVITIES
Out walking, running or hiking together? Start a live session for your
pack. Puzzles drop as you move, anyone can start a quick race, and a live
map shows where everyone is, with bones to walk to. Your spot is shared
only with that pack, and only until it ends.

CLUBS
Bring your run club, cycling group or walking crew. Post challenges to
the club, see the miles you all put in this week, and find public clubs
by name, city or sport.

EVERYONE ON HOUND
Join Global Hound Challenges right from Today: Pack Wars, Daily Doors,
weekly races and community challenges anyone can start.

TALK TRASH
Every challenge has a trash-talk wall with ready-made taunts that use the
real standings. Nudge a friend who is slacking and react to their
progress. You can mute anyone and report any message.

HIT YOUR GOALS
Set goals for steps, miles, workouts and water, and track your breathless
minutes, the time your heart works hard. Keep your streak alive and get a
nudge from your hound when you are behind: choose Gentle, Playful, or
Roast me if you can take it.

RAISE A HOUND
Every goal day and finished challenge earns Bones and XP. Dress your
hound up, move it into a house with a porch and a hot tub, and watch it
live: walks that turn up finds, a garden that grows with your steps,
bath day, playdates at the dog park and a birthday every year. Use your
hound as your avatar, or a photo of your own dog.

ON YOUR WRIST
Hound on Apple Watch shows your goal rings and streak, runs your fast,
logs an activity and adds water with a tap, with complications for your
watch face. Widgets for your Home Screen and Lock Screen, a fasting
widget, and story-ready cards to share your wins.

Hound reads your activity from Apple Health. It writes to Health only the
walks, runs, hikes and rides you record in Hound and the workouts you time
in it, and only if you allow it. Bones can be earned by playing or bought
in packs; they have no cash value and only buy things inside the app.
Watching an ad for Bones is always your choice.

Privacy policy: https://houndchallenge.net/privacy
Terms: https://houndchallenge.net/terms

### Keywords (100, comma-separated, no spaces, no repeats of the name)

steps,pedometer,walking,running,fasting,workout,reps,challenge,leaderboard,bowling,streak,dog,social

### What's New (4,000)

New in 1.3.0:

Take your hound for a walk: start a walk, run, hike or ride from Move and your hound walks the map with you. The route is saved with your miles, pace and steps, ready to share, and saved to Apple Health too if you like.

Count reps: the camera or your phone's motion counts push-ups, squats, lunges and more, toward your strength goal. Nothing from the camera is kept.

Fasting on your wrist: start or end a fast and log an activity from Apple Watch, and keep the clock on your Home Screen with the new fasting widget.

Move points: steps plus every workout, ride and lift, so everyone plays on the same board. Your day's Move ring fills with them.

New games, including Kennel Lanes bowling, and breathless minutes: the time your heart works hard, all day.

Plus fixes and smaller improvements.

## App Review notes (4,000)

Hound is a social fitness app. Notes for review:

- **Apple Health**: the app reads steps, distance, workouts and heart
  rate to score challenges, goals, Move points and breathless minutes.
  From 1.3.0 it also writes, only when the user allows it: the walks,
  runs, hikes and rides they record in Hound (with their route and
  distance) and the workouts they time in Hound. Background delivery keeps
  challenges current while closed.
- **Bones** are the in-app currency. They are earned by playing (goal
  days, finished challenges, a daily bonus) and also sold as consumable
  packs under You → Your look → Shop. Bones only buy cosmetic items,
  hound items, Streak Shields and entries into challenge pots. They
  cannot be cashed out or transferred, and only earned Bones can go into
  a pot. Purchases run through RevenueCat with StoreKit.
- **Rewarded ads** (Google AdMob, non-personalized only) are shown only
  when the user taps "Watch an ad" for Bones. A consent form appears in
  the EU/UK/Switzerland. There are no other ads.
- **User-generated content**: each challenge has a trash-talk wall limited
  to the challenge's members. Any message can be reported (reports go to
  the admin screen) and any member can be muted. Our terms state zero
  tolerance for abuse.
- **Location** (a Pack Activity's live map, 1.2.0): used only during a Pack Activity
  the user joins, shown only to that group, and deleted when it ends.
  Background location continues only until that Pack Activity ends, with the
  blue indicator showing. Live steps during a Pack Activity use Motion.
- **Recording a walk, run, hike or ride** (1.3.0, Move → Start an
  activity): location while the user records one, in the background too
  so the screen can be locked, with the blue indicator showing; it stops
  when they finish or discard it. The route is saved to their account and
  shown only to them, unless they share its picture.
- **Camera** (1.3.0, Move → Count reps): counts reps from the user's pose
  on the phone. No image or video is saved or sent anywhere. Counting
  with the phone's motion instead needs no camera.
- **Dog photos** (1.2.0): a photo of the user's own dog as their avatar,
  seen only by their friends. Each upload is checked automatically to be a
  dog and nothing objectionable; friends can report one, and reported
  photos are hidden until reviewed. Uploading can be blocked per user.
- **Sign in**: email, Google, Facebook, and Sign in with Apple.
- **Demo account**: [the existing App Review demo account's email and
  password]. It has friends, active challenges of several kinds and a
  Journey in progress, so every screen has data.

## App Privacy (the nutrition labels)

- Contact info: name, email (app functionality, account; linked).
- Health & fitness: fitness data (app functionality; linked; not tracking).
- User content: other user content, the trash-talk messages (app functionality; linked);
  photos, the dog photo used as an avatar (app functionality; linked; from 1.2.0).
- Location: precise location, a Pack Activity's live map (from 1.2.0) and
  a recorded walk's route (from 1.3.0) (app functionality; linked; not
  tracking).
- Identifiers: user ID (app functionality; linked); device ID (third-party
  advertising via AdMob; **tracking: No**).
- Purchases: purchase history (app functionality; linked).
- Usage data: product interaction (analytics, app functionality; linked).
- Diagnostics: crash data (app functionality; not linked).

## Screenshots

Apple needs the iPhone 6.9" set (1320 × 2868) and, while the build
supports iPad, the iPad 13" set (2064 × 2752). `frame.py` takes raw
screenshots and a caption and writes finished images into
`screenshots/out/`. Six, in this order, captions as given:

1.3.0's iPhone set (App Store Connect's 6.1"/6.3" set, 1206 × 2622) is
the three below, then 1.2.0's six as they were. The 3D lane is staging
only, so it stays out of store screenshots until it ships; walk maps get
their street names blurred before upload.

| New | Screen | Caption |
|---|---|---|
| 1 | Today: Your day's rings and Up next | Your steps, your fast, your moves. |
| 2 | Move: a walk recorded in Hound, your hound on the route | Take your hound for a walk. |
| 3 | Fasting: the clock and its stage games | Fasting, with a game at every stage. |

For later sets, the full list:

| # | Screen to capture | Caption |
|---|---|---|
| 1 | Today: Your day's rings (Steps, Fasting, Move) and Up next | Your steps, your fast, your moves. |
| 2 | A walk recording, or Move's "Recorded in Hound" card, your hound on the route | Take your hound for a walk. |
| 3 | A Step Race leaderboard with friends | Race your friends on real steps. |
| 4 | Kennel Lanes mid-roll, or another game's field | Bowl, kick and shoot on your moves. |
| 5 | Count reps, counting a set | Your reps, counted for you. |
| 6 | The Kennel, hound dressed up | Earn Bones. Spoil your hound. |
| 7 | A trash-talk wall with taunts | Talk a little trash. |

Raw screenshots go in `screenshots/raw/` named `1.png` … `6.png` (iPhone)
and `ipad-1.png` … `ipad-6.png` (iPad). Nothing in `raw/` is committed.
