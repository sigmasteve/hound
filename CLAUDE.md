# Notes for Claude

## New app builds

Whenever a new native build is planned or made (a version bump in
`mobile/app.json`, or any `eas build` for the App Store or the Android APK),
remind Steve to set the **Home banner** (Admin → Publish → Banner) so people on
older versions see where to get the new one. Template, with the new
version in place of `X.Y.Z`:

```
{if version=X.Y.Z}{else}Hound X.Y.Z is here. iPhone: update in the App Store at https://apps.apple.com/app/id6816764199 · Android: update on Google Play at https://play.google.com/store/apps/details?id=app.hound.mobile{/if}
```

- The banner matches versions exactly, so this shows to every version
  except the new one.
- When one store approves first, a condition can also check the phone
  (`lib/bannerTemplate.ts`, Steve, Dec 2026: "offer the users on which
  platform approves first ... their app store link"); several checks
  must all hold, and `!=` is "not". Start every condition with
  `version=` (never `!=`, never `platform` first): a phone that hasn't
  fetched this update yet only understands `{if version=...}`, and
  shows anything else as raw text. iPhones first, one branch per older
  version:
  `{if version=1.2.0 platform=ios}Hound X.Y.Z is here: update in the App Store at https://apps.apple.com/app/id6816764199{elseif version=1.1.0 platform=ios}(the same){/if}`
  (`platform=android` with the Google Play link for the other way round),
  then the full template above once both are live.
- Turn it on only once the builds are installable: released on the
  App Store (approved by Apple and released, not just uploaded), and
  released to production on Google Play (live since Nov 2026; the app is
  `app.hound.mobile`). The website's APK (`/downloads/hound.apk` in
  `site/vercel.json`, a Google Drive file) is now only the fallback under
  "Can't use Google Play?" on /get: update its Drive id and the version on
  `site/download.html`'s button when there's a new one.
- Remove it once most people have moved (Admin → App versions), or when
  the next version comes out.

While a new version is on its way, list the old one in
`mobile/scripts/also-publish.txt` so `npm run update:production` keeps
reaching it, and once the new one is out, Admin → App versions →
Minimum version moves everyone onto it ("A new native build, and moving
everyone onto it" in STAGING.md).

The rest of the release steps are in `mobile/supabase/STAGING.md` (build
profiles: Android testers get `npm run build:android:apk`, not
`--profile preview`) and issue #288.

## New features: engagement data on Admin

Every new feature ships with engagement numbers on the Admin screen
(Steve's standing ask): how many people have tried it, how many use it
now, and how. Build it in the same PR as the feature:

- An admin-only read on the server (`admin_<feature>_overview()`,
  security definer, checking `profiles.is_admin`, with pgTAP tests),
  like `admin_goals_overview` (0098) and `admin_water_overview` (0154).
- A fold on Admin with a one-line summary that shows without opening it
  (e.g. "12 with a water goal"), and a card inside with the detail, like
  `GoalsAdminCard` and `WaterAdminCard`. Admin is by subject (Steve, Dec
  2026: "I need more user-centric data in people and game-centric data in
  games"; AR1-AR8 on the design canvas, option A): Home (Needs you,
  Engagement) · People · Games · Fitness · Hound · Legends · Publish ·
  Settings, and People, Games and Fitness have pills (`PILLS` in
  AdminScreen, the pill kept on the phone). Put the fold where it belongs:
  People → Directory (people, admins, the default friend), Growth (signups,
  return rates, where people are, first week), In the app (Today, time in
  Hound, streaks, tours, ideas), Phones (versions, Health syncs, errors,
  the Watch, offline), Reach (pushes, emails) or Safety (Miles checks,
  reports, test accounts); Games → At a glance (every game from its play
  table, 0528's `admin_games_glance`: this week against last, new, came back
  on 2+ days, ever, where they played; a new game's play table joins its list
  and 0458's), Running now (Globals, step and distance
  challenges, community), Each game (one fold a game, A–Z), Rules (levels,
  unlocks, bonuses) or Sponsors; Fitness → Move, Fasting, Together or
  Clubs; Hound (the Kennel's games, walks, garden, care, the shop); Legends
  (the separate app's card, open); Settings (server speed, maintenance,
  Bones). Elsewhere in this file "Admin → Overview → Status" means People
  or Home, "Overview → Games" Games, "Overview → Fitness" Fitness,
  "Overview → Hound" Hound, "Overview → Hound Game" Legends, Social is
  People → Safety and Bones is Settings. Something waiting on an admin (a
  report, a miles day) is a row in Home's Needs you that opens its pill.
  A game's fold takes `glance` (its 0528 game ids), so it opens with the same
  four numbers (`GameGlanceStrip`); a new game's fold does too.
  A person's page is in pills too (0529, AR4; `AdminUserDetailScreen`,
  `PERSON_PILLS` in `admin/personPage.ts`, one read `admin_person_page`):
  Summary (last open, the Hound streak's week, Move points, games, friends,
  Bones, Lately), Moving, Games (in now, and every game from its play table:
  `admin_play_tables()` is the one list 0528 and 0529 read; a new game's play
  table joins it), Friends, Bones (Give Bones, bought, Testing) and Flags
  (miles days, reports, app errors, test account, ban and delete); something
  new about a person goes in the pill it belongs to. Miles checks' names open
  Flags (the route's `pill`). People → Growth → Stopped coming
  (`admin_stopped_coming`, `StoppedComingAdminCard`): opened Hound on 3+ days
  in the 4 weeks before the last 7 (or 14) days and not since, Return rates'
  opens.

Admin on a computer (Steve, Dec 2026: "Widen admin, sponsor reports and
challenge page", "Sidebar as drawn", "Search across all of Admin now"; W1-W2
on the design canvas): the web frame widens to the window while Admin, a
person's page, the sponsor reports or finances are showing, and to 860 for a
challenge's page (`web/wideFrame.ts`'s `ROUTE_SIZE`, sent to `webFrame.ts`
from RootNavigator's route changes). There (`useWideWeb`, the web at 900+),
Admin's tabs are a sidebar, each Overview subtab's folds are cards across
(`AdminGrid`), and an opened fold or Global is drawn in a pane beside them
(`AdminFold` portals into it, `adminPortal.web.tsx`). One search over all of
Admin, phone too: every fold inside an `AdminGrid` by its title, line and
`words`, the other cards (`SEARCH_PLACES`), Globals, sponsors and people. A
new fold goes inside its subtab's `AdminGrid`; a new card that isn't a fold
joins `SEARCH_PLACES`. Phone Admin is otherwise as it was.

Publish has subtabs the same way (Steve, Dec 2026: "make this cleaner ...
create sub-tabs for challenges, sponsors, etc."; `PublishTab` in
AdminScreen, kept on the phone): Challenges (Global challenges, Chase
labels), Sponsors, Daily (Daily reasons to open Hound) and Banner (the Home
banner). A new card that publishes or switches something on goes in the one
it belongs to, or a new subtab.

Publish → Challenges leads with the Globals (Steve, Dec 2026: "Search
functionality, Create new challenge should be on top of the admin screen, not
scrolling past 30-40 challenges"; GA1-GA5 on the design canvas): New Global and
a search (live and ended) on top, then chips Live / Starting soon / Ended /
Calendar (`sortForAdmin`, `globalPhase` in `challenges/globalChallenges.ts`);
ended ones only under their chip. Tapping a Global opens its actions in words
(members, announce, power users, sponsor and price, its report, Move points,
the page, Run it again, End it today, Take it down). Run it again opens New
Global filled in from it (`globalAgainFrom`, Create's `again`: the game,
length, goals, join window, prizes, who sees it, Move points; never the
sponsor, Steve: "an empty slate for sponsor"); New Global itself has one search
for templates and games, Run one again (`recentGlobals`) and the templates by
kind. The Calendar (`components/GlobalsCalendar.tsx`) is the next four weeks
with the gaps (`calendarGaps`: days with fewer than 3 Globals on). Globals in
the yard and Chase labels come after the list. Over 900 points wide the list is
two columns (`wideAdmin`), ready for a wider Admin on the web.

## Campaign links on the website

Every App Store and Google Play link on houndchallenge.net is tagged with
a campaign by `site/store-links.js` (Steve, Dec 2026), so App Store
Connect → Analytics → Campaigns and Play Console's acquisition reports
show installs from the site: the page's own name (`site-home`,
`site-get`, ...) or a visit's `?c=name` (e.g. `/get?c=ig-bio`, kept for
the visit), so one website link per channel tracks both phones. Apple's
provider token is 15499 (`APPLE_PT`). A new page with store links loads
`/store-links.js` and joins its `PAGE` list. See `site/README.md`.

## Vercel builds only what changed

The website (`site/`) and Hound on the web (`mobile/`) are two Vercel
projects, and each skips its build when nothing in its own folder changed
(Steve, Dec 2026: "it's deploying on every CI to both /site and /mobile"):
`ignoreCommand` in each `vercel.json`, run from the project's Root Directory,
`git diff --quiet HEAD^ HEAD -- .` (exit 0 skips). The mobile one also leaves
out `supabase/`, `scripts/`, `ios/`, `android/` and `targets/`, which don't
change the web build. A merge to master compares with the master before it, so
a PR's whole change counts. Each project's Settings → Git → Ignored Build Step
must be left on Automatic (or "Run my command" with the same line) for
vercel.json's to apply.

Only master deploys (Steve, Dec 2026: PR #966's preview hit Vercel's free
limit of 100 deployments a day, counted across both projects and every
branch push): `git.deploymentEnabled` in both `vercel.json` files is
`{ "**": false, "master": true }`, so a push to a PR branch makes no
deployment at all (an ignored build still makes one, and counts). No
preview links on PRs; test on staging and the master build.

When the limit hits anyway (Dec 2026: #972's site deploy at 21:32 UTC, "Deployment
rate limited — retry in 24 hours"; the 24 hours before it held about 21 hours of
preview deployments on every PR push, in both projects, until #967 turned them
off, plus 18 master merges × 2): the merge is in master but the site isn't. Before
saying something is live, check the merge commit's statuses (`gh api
repos/sigmasteve/hound/commits/<sha>/statuses`: "Vercel – hound" and "Vercel –
hound-mobile") or fetch the live page (houndchallenge.net is on this
environment's allowed hosts). A refused deploy isn't in Vercel's Deployments list,
so there's nothing to Redeploy (that rebuilds an older commit): once the 24 hours
are up, use the Deployments page's ⋯ → Create Deployment on `master`, or merge the
next site change, which deploys all of master. Now each master merge is 2
deployments (a skipped build is still one), so a heavy day of 18 merges is about
36. Steve also changed the hound project's dashboard settings so pushes don't
deploy (Dec 2026): read both `vercel.json` files before explaining what deploys,
and if a merged site change isn't live, check that the dashboard isn't stopping
master too.

## Hound's social accounts

Instagram https://www.instagram.com/movewithhound/ and Facebook
https://www.facebook.com/profile.php?id=61597660013474 (Steve, Dec 2026):
linked from every website footer (the home page's as icons) and You → App
("Hound on Instagram", "Hound on Facebook"). If the Facebook Page gets a
username, change the link in both places.

## Maintenance

Before Steve changes the server (a compute upgrade, a restart): Admin →
Maintenance schedules the window (0190), and when he asks for
"maintenance on", open a PR setting `site/status.json` to
`{"maintenance": true, "message": "...", "until": "<UTC time it should be back>"}`,
then another setting it back to `{"maintenance": false}` afterwards. See
`site/README.md`.

## Hound's look

The marks are Steve's daughter's (she has a branding degree; Dec 2026, the
Brand1-6 row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): the paw H (an H
in a paw's pad), the wordmark (chunky "Hound" with a small paw in the H) and
the lockup (the paw H with "ound", its d curling like a tail). In Hound's
lavender (a gradient, #b3a9f3 to #8371d1) on navy (#161826), navy on light.
The paw H is the app icon (Steve: "Paw H in lavender"): `assets/icon.png`,
the Android adaptive foreground and monochrome, the splash, the favicon, the
Watch's AppIcon and the website's `site/media/hound-icon.png`. The home
screen icon and the opening screen change with a new build (1.4.0); the share
cards (`ShareCard`'s logo is `icon.png`) and the website change sooner. The
three marks are in `assets/brand/` as SVG, traced from a screenshot of her
mock-ups: when her own vector files come, they replace these and the icons
are made again from them. In the app the top bar is the lockup at 32 pt, for everyone, admins too (`HoundLockup`, `brand/HoundLockup.tsx`; Steve: "put the 32 pt lockup in the top bar", so the bar keeps its height; the Brand7 board), and the paw H elsewhere is `HoundMark` (`brand/HoundMark.tsx`: sign-in, Connect Health); a paw that means your hound (in games, cards, Today's hound section) stays phosphor's `PawPrintIcon`. Every website page's header is the lockup in lavender (`/media/hound-lockup.svg`, `.brand-lockup` / the home page's `.home-brand`; Steve: "Definitely in the website header", then "the one with the logo H followed by the word") and its tab icon the paw H cropped tight on a navy rounded square so the H reads at 16 px (`/favicon.svg`, `/media/favicon-32.png`, `/favicon.ico` and `/apple-touch-icon.png`, Dec 2026; a new page links all three like the others); the home page's footer keeps the icon and the name. Under about 24 px high the wordmark's little paw
fills in, so tiny places take the paw H.

## Pull requests

Steve merges fast, often before the next message. So, every time:

- **Before pushing anything to an existing branch, check its PR.** If
  the PR is merged or closed, do not push there: branch fresh from
  `origin/master`, cherry-pick the new commits onto it, and open a new
  PR. (`gh api "repos/sigmasteve/hound/pulls?head=sigmasteve:<branch>&state=all"`.)
- **Before opening a PR, check the branch merges cleanly** into
  `origin/master` (`git merge-tree --write-tree origin/master <branch>`).
- One PR per batch of work; a new batch starts from a fresh branch off
  `origin/master`, never on top of merged history.
- Every migration has its own number. Check `origin/master` for the next
  one just before opening the PR (another batch may have taken it): two
  files with one number stop every staging deploy (`supabase db push` keys
  them by number; Dec 2026, two 0390s held staging back two days). A second
  one gets a longer number that sorts in place (`03901_...`), and
  `tests/setup-db.sh` fails a PR that has a duplicate.
- Before opening a PR with a migration, run the whole database suite, not
  only the new test: `01_security` fails any function a signed-out caller can
  run, so every new function, trigger functions included, gets
  `revoke execute ... from public, anon` (and `authenticated` for a trigger
  or helper). Dec 2026: 0407's `club_pins_on_leave` failed CI that way.
- After opening or pushing to a PR, watch its CI (subscribe to the PR's
  activity) and fix a failure straight away, without waiting to be told
  (Steve, Dec 2026: "you should be checking that, instead of always waiting
  for me").
- Keys and credentials never go in the repo or in chat. App Store
  Connect keys live in `ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_PRIVATE_KEY`;
  the Play service account in `GPLAY_SERVICE_ACCOUNT_JSON`.

## Similar games play the same

Steve's rule (Dec 2026, after Hound Range shipped with its own controls:
"the mechanics are inverse from other games, I'm used to pulling back to
deeper ... Please notate going forward for similar games, the mechanics
MUST be the same. This way, players can jump in and figure it out
faster"): a new game that's like one already in Hound copies its controls
exactly, and the same words for them. Before building one, find the game
it's like and read its screen first; change both together if the controls
ever change.

- Hitting a ball to a distance (Golf, Hound Range, any new golf-like game):
  Golf's controls (`GolfPlayScreen.tsx`). Put a finger anywhere on the view
  and pull down toward you, farther for longer (a full pull is `PULL_PX`,
  150 points), sideways to aim (pull left to aim right, `-dx / 2.5`
  degrees; the "pull down" hint shows until this phone has pulled once, the
  putting hint until it has putted once: `hound.golf.pulled` /
  `hound.golf.putted`, `hound.range.pulled`; Steve, Dec 2026: "this message
  pops up on EVERY hole ... Once you finish the first hole, you know how to
  do it"); the caddie picks the club for the yards (Auto, the shortest club
  that reaches), and a club tapped is yours for that shot only; tap Swing,
  then Hit as the marker crosses the middle (560 ms each way; early hooks or
  pulls it left, late slices or pushes it right). The same hint words:
  "Put your finger on the ... and pull down toward you. Pull left or right
  to aim."
- Putting: Putt-Putt's slingshot (drag back from anywhere: the direction the
  line, the length the strength), which Golf's 3D putting already follows.
- Rolling or flicking a ball up a lane (Kennel Lanes, Ramp Roll): swipe it up
  the lane itself (`FlickSurface`), read through the view that draws it, or
  the meters.
- Who swings (Golf, Putt-Putt, Hound Range in 3D): the same golfer pick
  (`GolferPicker`, `three/golferPref.ts`); a new 3D golf-like game uses it
  too, and so does who bats in the 3D ballpark (the Derby, Baseball) and who
  shoots in H-O-R-S-E in 3D, and who dunks in Hound Dunk.

## Sports fields are 2.5D

A camera that zooms (a `<G transform>`) always gets a transform string,
"translate(0 0) scale(1)" when it's off, never undefined: on a phone
react-native-svg keeps the last transform when the prop goes away, so
Kennel Lanes stayed zoomed on the pins after a roll (Dec 2026).

Every sport's field is drawn in perspective, like Soccer's pitch and
Baseball's ballpark: seen from behind the near end, the far end narrower,
a stand of fans behind it, players with shadows that shrink with
distance, and the real ball (SoccerBall, not a dot). Use
`mobile/src/components/perspective.ts`: draw on the ground in shares of
its width and length and put every point (lines, players, the ball,
replays) through `project()`, so they all line up. New sports start this
way; mock it up first.

The one exception is Hoops: its full court is seen from the sideline,
like a TV broadcast (Steve's pick, Nov 2026), so a replay can run the
length of the floor. It's still `perspective.ts` and `project()`, with
x along the court and the stand behind the far sideline
(`HoopsCourt.tsx`).
Taking your own shots (0206, `HoopsShootScreen.tsx`) is the other way
round: seen from behind the shooter, facing the basket, still through
`perspective.ts` and `project()` (y from the baseline out to 32 ft). The
replays of those shots stay on the sideline court.

Baseball's batting screen (0207, `BaseballBatScreen.tsx`) is seen from
behind home plate, facing the mound: the Baseball card's ground (560 ×
400, home at the bottom middle) in a steeper perspective, so the plate
and your hound with the bat are big and the outfield and the stand
small. Every point still goes through `project()`.

H-O-R-S-E's own shots (0209, `HorseShootScreen.tsx`) are on the half
court seen from above half court, looking at the basket: u across (−1..1,
`0.5 + u/2` on the ground) and v from the baseline (0) to half court (1),
through `project()`, with the stand and the scoreboard (both players'
letters) behind the basket, the bench on the right sideline and the day's
chair in the lane. The parking lot and the rooftop have their own outside
scene (the street, a HOUND billboard, the gym's lit window). The court
never scrolls away, and the meter and Shoot stay pinned (Steve's ask). The
choices are in view too (Steve, Dec 2026, a recording of the options
squeezed into two lines: "I cannot see the options, should they be
somewhere else, maybe on screen"): where you shoot from is a row of pills
along the top of the court (Floor or Bench, Stands, Rafters, Parking lot,
Rooftop, a lock and the K a day needs on the ones not yet open), the calls
one row of chips right under it (sideways when they don't fit), and in 3D
Shoot with sits in the court's bottom right; only the call's words, the
day's Move points, the stakes and the last shot scroll.

H-O-R-S-E in 3D (Steve, Dec 2026: "Now do H-O-R-S-E in 3D"): on a 1.3.0
build (`HAS_3D`) by default, a 3D switch in the header kept on the phone
(`hound.horse.3d`), 2D before; no server change. `horse3d/horseWorld.ts`
(plain three.js behind `Horse3D.tsx`'s lazy require, `horseUi.ts`): the
gym's half court in feet (`geom.ts`: x = u × 25, z = v × 47 from the
baseline, the rim 10 ft up over `BASKET_V`), the wood floor and its lines,
the painted lane, the basket with its glass, rim and a net a swish shakes,
the stand behind the basket full of fans (people, not eggs: Steve, Dec 2026,
after the craps crowd; `three/crowd.ts`'s `Crowd`, the craps figure built
low-poly, seated or on their feet with arms up for a cheer, instanced a part at a
time so a stand is ten draws; the 3-Point Contest and Hound Dunk's side stand use
it too), the scoreboard hung over the
baseline with both players' letters in dots, the bench, the day's chair,
the rafters' catwalk; the lot and the roof are a street scene of their own
(`EXT`: the gym's brick wall and lit window with a hoop inside, the HOUND
billboard, the lot and the building across the road). Who shoots is the
golf games' pick (your hound with the ball, or a man or a woman in
golfer3d.ts's jump shot, `setShoot`; 0378 lets `note_golfer` take
'horse'). Aiming is from above half court like the 2D court: a tap is read
through geom.ts's overview camera (`unprojectFloor`; the stands and rafters
rings through `projectOverview`), the world drawing through the same
`OVERVIEW` and `fovFor`, so change them together. The shot is from behind
the shooter (`shotCam`), the ball through each call in order (`legs3D`,
geom.ts, the 2D `legsFor`'s idea in feet; `legsTiming` gives the screen
its banner time), and the setter's make shows as dots while you match it.
Shoot with: Meter | Swipe (Steve, Dec 2026: "swipe to shoot as the camera
moves around the court, and the ball arcs into the rim ... like baseball
swing, keep the meter as well"; `horse3d/shootWith.tsx`, kept on the phone,
the meter the default, the swipe 3D only): Shoot, then flick up on the
court; how hard the flick ends (`endSpeed`, against `flickFor`, firmer from
farther out) and drifting off straight add up to the meter's own 0..1
mark (`swipeToMark`), so the server gets the same number either way. A
swish drops clean, another make rolls round the rim and in, a miss in the
green rims out (`legs3D`'s `RimWay`), and from the floor or the bench the
camera swings round the court to the rim as the ball arcs.
From the lot or the roof (Steve, Dec 2026: "something amazing for shots from
outside the arena ... follow the ball in a cinematic way from outside into the
gym"), the camera leaves the shooter's shoulder and chases the ball across the
street (off the billboard too), closing in until the lit window fills the
picture and its light flashes; then it's inside, under the same window high
on the gym's far wall (`IN_WIN`), riding the ball down in slow motion and
easing round to the side as it drops into the real rim (a swish, or the rim
roll), with a comet tail behind it (`outsideCam`, `windowAt` in geom.ts;
legs3D's make from outside goes window, then `IN_WIN` to the rim). A miss is
chased toward the wall and watched off the brick from 50 ft out, a touch to
the side (Steve's screenshots: closer, the picture was all brick). Outside,
the aiming camera is over the shooter's right shoulder (`shotCam`), so the
shooter stands to the left and the window is clear. From the rafters (Steve's
screenshot: a beam hid the shooter and the catwalk the basket) the camera is
high over the right shoulder, the catwalk a railed grate that ends at the
shooter's feet and runs back behind them, and no beam crosses the spot; from
the stands it's higher and closer, over the fans' heads.
From the stands and the rafters the camera comes down beside the rim as the
ball drops (from the stands arcing over the backboard), so you see it go in
or not. Replay (a player in Talk, Dec 2026: "I couldn't see it go in ...
Should have a replay option"): "▶ Replay your shot" / "Sam's shot" over the
court while you aim plays the last shot again, 1.6× slower (`REPLAY_SLOW`,
`startReplay`), 2D and 3D, from the same spot and calls with the timing and
green it was judged on (0379: `horse_shot_json` carries `timing` and `win`),
and a "Replay · Swish!" banner as it lands. The challenge page's H-O-R-S-E card has
"▶ Watch it" on the shot to match and "▶ Watch" on each Lately shot (Steve,
Dec 2026: "where is the replay", looking at the card): it opens the court
with that shot (`HorseShoot`'s `replay` param, `replayOnOpen`) and plays it
once the court is up. In 3D the result banner sits at the bottom of the court, not over
the rim the camera ends on (Steve: "rims out, covers the rim").
Surfaces with texture (Steve, Dec 2026: "they look more 2D within a 3D
world. We should have more texture, lanes on parking lot, buildings looking
like it"): `three/texKit.ts` paints them on the phone, no image files: brick
and cinderblock with normal maps, asphalt, concrete, a hardwood court and
building fronts with windows (`facade`), each a known size in feet so a face
fits it (`faceMat`, `boxMats`: a material a face, so bricks are one size on
every side). One noise field is shared and each surface is made once a session
(about 0.9 s for H-O-R-S-E's set without a JIT, so keep new ones cheap and
cached). H-O-R-S-E's gym (maple floor, block walls) and street (the lot's
stalls, wheel stops, arrows, light poles and cars on wheels; curbs, the road's
double yellow and a crosswalk; brick gym with a stone-framed window and glass
doors; windowed buildings and a skyline; sun shadows) use it first; a new 3D
world uses it rather than flat colours. Tinted surfaces (texKit's `Tint`s, made once a session) are
light grey patterns for a material's colour to tint, so a themed world (Fetch Trail)
keeps its colours; `tintTex` clones one with its own repeat and offset. The
tinted set: ground, tuft, dirt, leaf, bark, water, clay, gravel, sand, fine
turf, felt, wood, lane boards, seats and padding; `planarUV` and `boxUV` give
hand-built meshes and boxes texture coordinates to scale. `disposeTree` frees each material's
map and normal map, arrays too.
How to play in 3D (`horse3d/howTo.tsx`).

Since 0231 batting is for real: the pitch crosses somewhere (px, py in
half-widths of the zone; `components/baseballSwing.tsx`) and you tap where
it crosses as it gets there, after a quick 3-2-1 (the Pitch button is
pinned at the bottom, so the countdown says look up). The Derby swings the
same way. Since 0245 that's a choice: "Swing with" over the button picks
the timing meter (the default, timing only, no countdown) or tapping the
ball, kept on the phone (`useSwingMode` in `baseballSwing.tsx`) and shared
by the at-bat and the Derby (Steve, Nov 2026: tapping felt too hard). The batting screen has three tabs: At bat, On the mound
(`BaseballMound.tsx`: seen from behind the mound facing home, its own
ground from the backstop (y 0) to the mound (y 1) through `project()`,
the zone and everyone at the plate sized to the zone so a thumb can aim)
and Steal (`BaseballSteal.tsx`: the batting view, you leading off first).

The Home Run Derby's at-bat (0211, `DerbyBatScreen.tsx`) reuses Baseball
batting's view and drawing (`FieldArt`, `Batter`, `Figure` and `P()`,
exported from `BaseballBatScreen.tsx`): behind home plate, facing the
mound, with the distance markers (330 / 375 / 410) and the sponsor's sign
on the center-field wall, and the outfielders playing deep. Like
H-O-R-S-E, the ballpark never scrolls away: only the message and today's
swings under it scroll, and the bar and Pitch / Swing! stay pinned.

The Derby and Baseball's At bat in 3D (Steve, Dec 2026; mock-up
claude.ai/artifact/LoiCnXGnL7LUr3fHgzipPH: "Camera after contact follow with
Plate and Side to switch. Dusk now is good. Same avatar/character bats. Yes
to fireworks. Baseball should be consistent"): on a 1.3.0 build (`HAS_3D`)
by default, a 3D switch in the header kept on the phone (`hound.derby.3d`,
`hound.baseball.3d`), 2D before; no server change. One ballpark for both
(`ballpark/parkWorld.ts`, plain three.js behind `Ballpark3D.tsx`'s lazy
require; `ballpark/parkUi.tsx` has the loader, the prefs and the camera
pills): dusk, the wall at 330 / 375 / 410 in LED dots, foul poles, the
warning track, the stands and their fans, light towers, the center-field
board in dots (the Derby's homers and a homer's distance, Baseball's count)
and the Derby's sponsor sign on the wall, lit when it's hit. Feet, home at
the origin, center field down -z. Who bats is the golf games' pick
(`GolferPicker`, `useGolfer`; 0377 lets `note_golfer` take 'derby' and
'baseball'): your hound with a bat on its rig, or a man or a woman in
golfer3d.ts's batting mode (`setBat`: upright, a level swing plane,
`BAT_ARMS` etc.; Golf's swing is unchanged). The server decides every swing
as before; `ballpark/hit.ts` turns its answer into a ParkHit (`derbyHit`,
`baseballHit`: where it goes, how far, who fields it) and `hitTiming` is
shared by the world and the screens, so the banner lands with the ball. The
pitch: the camera behind the plate, the catcher crouched aside and fading
while it comes in (Steve: the catcher covered the plate), the zone drawn
bigger than life in tap mode and reported to the screen (`'zone'` event)
for `tapToZone`; Baseball's grip tell over the pitcher. After contact the
camera follows the ball (kept over the field), or Plate or Side
(`hound.park.cam`, shared); after a homer it turns to the board, and 450 ft
or more (`FIREWORKS_FT`) sets off fireworks over it. Replay watches the last
ball in play from the side, slowed. The Derby in 3D has How to play
(`ballpark/howTo.tsx`). Surfaces with texture (Steve, Dec 2026: "start on ballpark, Golf,
Putt-Putt and Kennel Lanes"; texKit's tinted surfaces, tiles in meters so
parkWorld's `tinted` converts from feet): grass on the outfield's stripes and
the infield square, raked clay on the infield, the mound and round the plate,
a gravel warning track, padded panels on the wall and rows of seats in the
stands (`ribbon` takes how many tiles along and across).

A Most steps challenge is a race too (0233, `StepRace.tsx`): a straight
track seen from behind the start, one lane each, the finish under the
stand, through `perspective.ts` and `project()`. Its story (yesterday's
replay, the daily rival, bounties, checkpoints, the Blackout and the
finish) is worked out in the app from daily steps (`stepStory.ts`,
`StepStoryPanel.tsx`); the Distance pool's trail is `PoolTrail.tsx`.

In 3D the race is a winding trail (0471; Steve, Dec 2026: "The track doesn't
curve and it highlights 70K as a static 10K a day ... tagging someone to chase
for the next day"; he picked A of MR1-MR7 on the design canvas): on a 1.3.0
build (`HAS_3D`) the live race, yesterday's replay and the finish are
`race3d/raceWorld.ts` (plain three.js behind `Race3D.tsx`'s lazy require in
`RaceView.tsx`; older phones keep `StepRace`). No fixed finish: the leader is
`LEAD_S` along and the markers are real totals ("80K"; `raceTrail.ts`:
`scaleFor`, `markerStep`, `trailAt`), so passing 70,000 on day 3 isn't a
"finish". Everyone runs: you, whom you chase, who's chasing you, the leader and
the three either side of you are hounds in their Kennel looks with tags
(`namedIds`; the tags are React Native over the picture, from `labels()`), the
rest small tokens in their coat colour. Me / Leader / Whole field chips pan the
camera (`setCam`), and Leader and Whole field come back to you after
`HOLD_S` (Steve: "camera pans to show the field or leader and then comes
back"); Me is always behind you facing the way you run (Steve, Dec 2026, his
recording leading by 47K: leading, it used to turn round, his hound faced the
camera and the signs read backwards; signs have a face each way now), with
the gap to the one ahead, or leading, to the one behind, under the chips.
Whole field frames everyone (`fieldShot`: tried on a camera and moved in or
out until the field fills the picture under the chips), each runner tagged
beside it (place and first name) and grown to read; an empty stretch longer
than `GAP_CAP` is squeezed and marked with its real size ("47K gap",
`trailMap`), so one runaway leader doesn't shrink the pack to dots. The flags
under the race are round totals (`flagStep`, `milestones` in stepStory.ts),
not shares of 0233's fixed course (the 2D track keeps those). Today's race is
first on the page, yesterday's replay under it (Steve: "the replays, if any,
should never be above the current day"), and a running race reads the board
again every minute while the page is open, the hounds running on from where
they are (`RaceWorld.update`; "updated N min ago" on the clock). The GL view
mounts only while focused and active (as the yard). How to play is
`race3d/howTo.tsx`.

The chase (0471) replaces the auto-picked rival in a race with rivals on
(`race_chase_on`: `race_chase_config.enabled`, kind steps, `step_rivals`). Each
day you chase one person: the one you picked the night before
(`race_chase_pick`, someone at or above your total, one a day, the next day by
your own clock; `race_chase_unpick` gives it back to Hound), else whoever was
just ahead when the day began (`race_just_ahead`, `race_chase_ensure`, `auto`).
Catching is winning the day head to head (Steve: "to make it interesting for
folks who will never make the top of the leaderboard. In order to pass, they
will still need to have more total move points"): the day settles at noon the
next day for both (`race_chase_settle`, so late syncs count): caught pays the
chaser `caught_bones` (25), held off pays the target `held_bones` (25) once a
day however many chased them, nothing when both are 0, never a test account,
and a person's chase Bones for a day stop at `day_cap` (50) across all their
races (`race_chase_paid`).
The tagged person is told ("Sam is chasing you tomorrow"), and both get the
result (`race_chase_push`: the daily standings switch, 9 AM to 9 PM,
`daily_push_log` kinds `race_chase_*`, data type 'race_chase' opens the
challenge); pg_cron `hound-race-chase` (`race_chase_tick`) at :22 and :52. On the
page (`race3d/ChaseCard.tsx`): today's head to head bars, who's chasing you,
who tagged you for tomorrow, and Pick tomorrow's chase (people ahead, nearest
first, the gap in minutes of walking); yesterday's story says who you caught or
held off. Admin → Overview → Games → Move races: the chase
(`admin_race_chase_overview`, `admin_set_race_chase_config`, `note_race_chase`).

Cricket by hand (0234, `CricketPlayScreen.tsx`) is seen from behind the
bowler, facing the batter: the pitch down the middle of its own ground
(x = 0.5 + line × 0.1, y from the bowler's end to the batter's) through
`project()`, with the sight screen and the stand behind the batter. It
reuses Baseball's `Batter` and `Figure`, and the 3-2-1 and tap marks from
`baseballSwing.tsx`. The match card's ground (`CricketGround`) stays
behind the batter.

Cricket Nets (0374/0375, `NetsScreen.tsx`, kind `nets`, Global only;
Steve, Dec 2026: "build it as a global and regional challenge ... with a
switch on 'training', on/off per challenge. I want to be able to create
one for my users in India and be able to let them validate it first,
before making it a more global game"; mock-ups Nets1-5 on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY) teaches cricket an over a day.
It's Cricket by hand's screen and controls (the pitch, `GroundArt`,
`ballAt`, `P()` and the rest exported from `CricketPlayScreen.tsx`, with a
net down each side and only the keeper), so whoever learns here can play a
match the same way: change them together. Each day has a lesson
(`nets_lesson`: basics, boundaries, length, spin, out, round again on a
long Nets; the last-but-one day you bowl, the last is the super over,
`nets_config.super_mult`), and the server bowls the over to fit it
(`nets_delivery`, seeded per challenge, day, over and ball, the same for
everyone) and judges every ball with team Cricket's rules
(`cricket_shot_outcome`, `cricket_delivery_outcome`). An over is 6 balls:
batting scores its runs less 5 a wicket, bowling 30 less their runs plus 10
a wicket, ×2 on the super over; a day counts its best over and the board
adds the days, ties to sixes. One over a day is free, +1 per 2,500 Move
points up to 3; 1,500 strength is power, 1,500 cardio a steady eye (timing
counts 20% closer): all `nets_config`, Admin's, and each over keeps the
numbers it was played with. Training (`nets_games.training`, on unless
off: Create → Global's Training switch, or the admin's switch on the
game's card, `nets_set_training`) changes only the words: the day's lesson
card over the pitch before the first ball (`nets/lessons.ts`, a baseball
comparison and the words to know; `note_nets_lesson` counts seen and
closed), and each ball explained in plain words under the pitch
(`explainShot`, `explainBowl`). Regional is a Global's Who sees it (0351).
Every player's day turns over at their own midnight, and a Global for
some countries opens at theirs (0376). Prizes 500/300/200, 100 for 4th-10th, 5 Bones a six.
Admin → Overview → Games → Cricket Nets (`admin_nets_overview`: each game
with Training and countries, by country, each lesson seen / closed, and
how many went on to a team Cricket match).

The 3-Point Contest (0381/0382, `ThreePtScreen.tsx`, kind `threept`, Global
first; Steve, Dec 2026: "build the 3-point contest as a Global - don't forget
about sponsorship placements: On the court, potential sign from rafters, extra
ball if go to link"; mock-up claude.ai/artifact/DqjwNpwwn1dqL7fZUtW6dV) is
the 3-point shootout in 3D only, on a 1.3.0 build (`HAS_3D`; older builds see
the board and Update Hound, like Hound Pinball). A round is five racks round
the arc (left corner, left wing, top, right wing, right corner), five balls
each, against a 60 s clock that runs through the jog between racks; the last
ball on a rack is a money ball (2) and every ball on the money rack you pick
before the round is too: 34 at most. The shooting is H-O-R-S-E's, the same
switch and words ("Similar games play the same"): Shoot with Meter (Release!
in the green, the dark middle a swish) or Swipe (flick up the court, firmer
from farther out; `threept/rules.ts`'s `swipeMark` is `swipeToMark` with the
rack's feet), and who shoots is the golfer pick (`GolferPicker game="threept"`;
`note_golfer` takes 'threept'). The phone judges each ball the server's way
(`judge`: d = |m − 0.5| against the round's green, the middle quarter a
swish, the rest of the green a roll in, up to twice as far a rim out, else
short or long; `threept_judge`: change them together) so the picture is
immediate, and sends every mark with its time at the end
(`threept_round_finish`): the server judges the round again, checks the
shots' order and spacing (200 ms apart, the last by the clock + 1.5 s), and
its answer counts. A round's numbers are kept with it (`threept_rounds.green`
already widened by Hot hand). Starting a round closes one left open at 0, so
the screen never starts twice. One round a day is free, +1 per 1,500 Move
points up to 3; 1,500 strength Move points is a Hot hand (the green 25%
wider), 1,500 cardio Fresh legs (+5 s): all `threept_config`, Admin's. A day
counts its best round and the board adds the days. Prizes 500/300/200, 100
for 4th-10th. The court is H-O-R-S-E's gym (`threept/threeptWorld.ts` behind
`ThreePt3D.tsx`'s lazy require, reading the screen's `ThreePtView` every
frame; `threept/geom.ts`: the racks in H-O-R-S-E's feet, `feetToRim`,
`shotTiming`, which times the screen's banners with the ball). Admin →
Overview → Games → 3-Point Contest (`admin_threept_overview`: rounds, makes,
swishes, money balls, which money rack people pick, the perks, the sponsor's
deep ball; the numbers to change).

Hound Dunk (0383/0384, `DunkScreen.tsx`, kind `dunk`; Steve, Dec 2026, after
a player asked for "a dunk contest next where you have to swipe at different
time intervals and directions to do different dunks": "This will also need to
be a community-style challenge in addition to global ... make the dunks as
realistic as possible"; mock-up claude.ai/artifact/Y5Eiimawhz34q5WCLjqu2A) is
a dunk contest in 3D only, on a 1.3.0 build (`HAS_3D`; older builds see the
board and Update Hound), a Global or anyone's game (Create → Play it yourself,
with friends from a day, or community from 3: `publish_community_challenge`
takes 'dunk', a `dunk_on_create` trigger sets a non-Global up as it's made, no
Bones prizes, Move points on; `settle_challenge_score_core` ranks it 35 / 25 /
15, 5 for playing, `dunk_pay` places a non-Global). Pick a dunk, tap Go: the
dunker runs in from the top of the key and you swipe up as the ring closes on
the take-off (every swipe up jumps: early leaves from farther out and lands
short, late runs under the rim; the moves still play), then each arrow of the
dunk's swipes as its ring closes in the air (⟳ a circle). The first beat in the air is the top of the jump
(`leadMs`, 560 ms, the ball well over the rim: `apexFt` 4.6 ft, 5.2 from the
line or over the car) and the last swipe starts the slam (`hangMs` = the rise,
a beat between swipes, `SLAM_MS`), so the ball goes down as you swipe it
(Steve, Dec 2026: "the player doesn't get above the rim, so I'm unsure when to
hit the down swipe"; the beat was 380 ms in, still rising, and the slam a beat
later). The take-off has a spot on the floor that lights up and goes green on
the beat (`showTakeMark` in dunkWorld.ts), a tick on each of the last two steps
(`STEP_TICKS_MS`), and every ring closes onto a fixed target ring that goes
green in the window. The dunks
(`dunk/rules.ts`'s `DUNKS`, the server's `dunk_list()`, the same ids and
order): Two-hand slam ↓, Tomahawk ← ↓, Reverse → ↑, Windmill ⟳, Between the
legs ↓ ↑ ↓, 360 ← → ↓, Free-throw line ↑ ↓ (from the line, 19 ft out). The
phone grades every swipe the server's way (`grade`: |dt| against perfect_ms 90
and good_ms 175, ×1.3 with Big hops; `madeDunk`; `dunk_grade`: change them
together) so the dunk plays at once, and sends each dunk as it lands
(`dunk_attempt`, with its idx, so a retry gets the same answer); the five
judges' cards (6-10 made, 4-10 missed, harder and better timed higher) and the
points are the server's (`dunk_cards`), ×1.5 on the dunk of the day (one of
the six past the slam, the same for everyone, `dunk_of_day`). Three dunks a
round, the best two count; a day counts its best round and the board adds the
days. One round a day is free, +1 per 1,500 Move points up to 3; 1,500
strength Move points is Big hops (wider timing), 1,500 cardio Hang time (the
beat in the air 700 ms, not 560): all `dunk_config`, Admin's, and a round keeps
the numbers it started with (the round json's `rules`). Global prizes
500/300/200, 100 for 4th-10th. The timing (`RUN_MS`, `takeZ`, `leadMs`,
`hangMs`, `apexFt`) is in rules.ts and the 3D world flies the dunk from it, so
the picture lands on the beats the screen grades. The world
(`dunk/dunkWorld.ts`, H-O-R-S-E's gym, behind `Dunk3D.tsx`'s lazy require,
reading the screen's `DunkView` every frame): the camera behind the dunker for
the run-up, a low side-on broadcast angle in the air, close on the rim for the
slam, then on the five hound judges at their table raising the cards (0.7 s
after landing, 180 ms apart; the screen's total waits for the last); a made
dunk goes down through the rim, the net snaps and the dunker hangs on the bent
rim (not on the reverse); a miss clangs. Who dunks is the golfer pick
(`GolferPicker game="dunk"`): your hound gallops with the ball in its mouth,
rears up and dunks with its front paws, or a man or a woman in a jersey and
high-tops (`makeDunker` in golfer3d.ts, arms and legs two fixed-length
segments by IK, so nothing stretches). The scoreboard says the dunk and the
round in dots. Sponsors (surface `dunk`): "Presented by", their name at centre
court and banners from the rafters (as the 3-Point Contest), their car parked
under the rim (`car`: a visit to their page from the game,
`dunk_sponsor_visit`, unlocks it for the day; then each dunk can jump it from
just inside the line, +3 made, `car_pts`; a missed take-off lands on the
hood), and their message after a round. Admin → Overview → Games → Hound Dunk
(`admin_dunk_overview`: each game, rounds, each dunk tried / made / average,
take-offs, the dunk of the day, the perks, the car; the numbers to change).

Hound Craps (0416/0417, `CrapsScreen.tsx`, kind `craps`; Steve, Dec 2026: "I
just learned how to play the game of Craps in Las Vegas last week ... With Paw
Coins as the currency and move points give you tokens"; "Solo/Global first to
test, friends' a fast follow ... Option to have chips reset or continue all
week ... Each new instance of a Craps game should unlock ... a switch for any
bet ... Just 3D only"; "Bones and paw coins for top 10 in global ... Give an
option for morning top-up"; mock-up Cr1-Cr7 on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY) is a real craps table in 3D only, on
a 1.3.0 build (`HAS_3D`; older builds see the board and Update Hound), a Global,
a friends' table or Just me (Create → Play it yourself). The chips are the game's own, like Roulette and Slots:
`start_chips` (500) to start, +50 per 1,000 of today's Move points up to 500 a
day, and out of chips a rebuy of 100 per 1,000 Move points today; nothing takes
Bones, money or wallet Paw Coins in, and a Global pays out only by place
(Bones 500/300/200 and 100 for 4th-10th, Paw Coins 1000/600/400 and 200 for
4th-10th, to the Prize Counter's wallet). The board is chips won: chips in
hand and on the table less every chip given. Create's options
(`craps_set_options`, locked after the first roll but Training; since 0462 the
game's creator, or an admin, can still open the whole table while it runs:
`craps_open_table`, `craps_can_open`, one way only, from the levels sheet's "Open
the whole table for everyone"; Steve, Dec 2026: "Users are complaining about
craps not having everything unlocked"): Chips Fresh
each day (yesterday's net banked) or Carry all week (one bankroll), with a
Morning top-up to 200 for Carry all week; Bets Unlock as you play or Any bet;
Training (the call and each roll explained under the table). Levels
(`craps/rules.ts`'s `LEVELS`, the server's the same): your level in a game is
how many Craps games you've joined, this one counted, up to 5, so each new
game opens more of the table whether the last one was finished or not: Rookie
Pass Line, Odds and Place 6 & 8 (0419; Steve, Dec 2026: "open Place 6 & 8
from the first game"), Regular the Field and Come (0420), Pro Don't Pass and
Don't Come, High roller Hardways and the other Place bets, Pit boss the
one-roll bets. The bet ids, payouts and timing are shared (`rules.ts`'s
`BETS`, `craps_roll`: change them together); the server rolls fair random dice
and resolves every bet, and the phone only shows it. Move-point perks: 1,500
cardio is Second wind (the day's first seven-out keeps your Pass Line), 1,500
strength High roller (Odds to 5×, 200 a spot). All `craps_config`, Admin's. On
the table (`craps/crapsWorld.ts` behind `Craps3D.tsx`'s lazy require; the
spots in `craps/layout.ts`): tap a chip then a spot to bet, hold a spot to
take a Place, Hardway or Odds bet down, flick up the felt (or Roll) to throw;
the dice bounce off the back wall, the chips slide to and from the bank, and
the puck says the point. The crowd is people (Steve, Dec 2026: "use man/woman
figures from our golf and basketball games ... with a drink"): golfer3d.ts's
`makeDunker` with a `DunkerDress` (a shirt, trousers, no number), two at the rail
on each side of the far half and a row behind the stickman, drinks in hand or on
the rail; each is merged into a mesh a material while still (`bake`) and posed
only to cheer (the point made, a natural, a big win) or groan (a seven-out or
craps on the come-out: hands on heads, some turning away; `groan()`). Up next shows a game with chips and no roll yet today.
The board is everyone at the table (0431; Steve, Dec 2026, on a 45-player Global:
"Where is the rest of the leaderboard. I need to see who is playing"): `craps_board`'s
Top holds the first 200 who've rolled, then everyone who's joined but not rolled (no
place, "No rolls yet"); the card shows the top 3 and the people either side of you
(`AroundYou`, See all) and "Board: Top, Friends, Your club ›" opens `GameBoardSheet`.
The other newer games' Top boards still stop at 25 and you. Paw Slots, Long
Shot and Bullseye do the same as Craps (0436; Steve, Dec 2026, on a 46-player
Weekly Paw Slots: "Similar to craps, why is this leaderboard only showing 10"):
their state's board is the first 200 and the people either side of you (it was
the top 10), everyone who's played first, then whoever's joined but not played
(`played` false: "–" for a place and "Not yet"), in the card's `AroundYou`
with See all.
Admin → Overview → Games → Hound Craps (`admin_craps_overview`: each game, rolls,
every bet placed, won and lost, levels, where the chips came from, rebuys,
top-ups, the perks, what was paid; the numbers to change).
The friends' table (0418; Steve, Dec 2026: "Build the friends' table for
Craps"; mock-up Cr7): every game that isn't a Global is one shared table (Just
me is a table of one and plays as before; a Global keeps everyone at their own
table, `craps_roll_own`). One shooter and one point (`craps_games.shooter`,
`point`, `streak`): only the shooter rolls (`craps_roll` routes through
`craps_roll_dice` to `craps_roll_table`), everyone else puts chips down
between rolls (`craps_bet`, checked against the table's point; what went down
is written onto their next roll's row, `placed_since`), riding with the shooter
(Pass, Come) or against (the Don'ts), and the shooter's roll settles every
seat's bets with the same dice, each with their own Second wind. The dice pass
round the seats in the order people sat down (`craps_seats`,
`craps_next_shooter`) on a seven-out (the shooter's Second wind keeps them),
when the shooter passes them (`craps_pass_dice`), after
`craps_config.shooter_wait_min` (120) with no roll, and when the shooter
leaves (`craps_table_tick`, run as the game is read and every 10 minutes by
`hound-craps-tables`); each pass is a push to the new shooter and a heater
(`heater_rolls`, 8 rolls without a 7) a push to the rest, once a hand
(`craps_notify`); `craps_passes` keeps every pass. 6 seats (`table_seats`;
Create allows 5 friends). `craps_state`'s `friends_table` has the shooter,
the seats with their chips with and against, when the dice pass, and the
table's last roll with what it did to your bets; the screen reads it every 4 s
and plays a friend's roll on your table (`CrapsScreen`: the seats row, Put N
down for a non-shooter, Pass the dice for the shooter), the card says who has
the dice, and Up next has the shooter's roll on the live clock (`crapsShoot`).
Admin counts a table roll once (the shooter's row; every seat's bets still
count) and shows the tables (`admin_craps_tables_json`: seats, rolls, bets on
a friend's roll, how the dice passed, heaters).

Hound Roulette's wheel (0236, `RouletteScreen.tsx`) is a flat wheel, not
a field: the server picks the slot (`roulette_segment`, seeded) and the
wheel only turns to it, so the slots' order in `challenges/roulette.ts`
must match the server's. Points come only from doing tasks and leave only
as Bones and the Lucky Bandana at the end: nothing in it may take Bones or
money in (Steve, Nov 2026: playful, not gambling).

Paw Slots (0242, `SlotsScreen.tsx`) is a machine, not a field: the server
picks where the reels stop (`slots_spin`, random) and pays every line; the
reels only turn to it, so the strips in `challenges/slots.ts` must match
`slots_strip`, in the same order (the order also sets how often 3 and 5
lines win: Steve's 3 in 8, 7 in 9 and 17 in 20). Spins come from steps, a
workout and Paw Coins only; Paw Coins leave only as the pool paid by place
at the end: nothing in it may take Bones or money in.

Paw Coins reach the Prize Counter's wallet (0243) from Global challenges
only (0347, Steve, Dec 2026: "Paw coins only for Global challenges"): a
Global Paw Slots' coins when it's settled, and a Global Ramp Roll's balls
(0345). A friends' or community game can be made by anyone, as often as
they like, so its coins are only its score. A new game that pays Paw Coins
checks `is_global` the same way. The one exception is the hound game (0488,
below): the server sets its amounts and a day's most, so playing more can't
print more.

Long Shot (0247, `LongShotScreen.tsx`) is a range seen from behind your
bench (`LongShotRange.tsx`: the lane from the far berm (y 0) to the bench
(y 1) through `perspective.ts` and `project()`, plates at `plateY()`), with
the gallery beside the firing line, not behind the plates (that's where
the rounds go). The server flies every round (`longshot_fly`, G7 drag) and
sets each day's air and wind (`longshot_conditions`, the same for
everyone); the app draws the flags and the reticle's sway with the same
formulas (`longshotFlagWind`, `longshotSway` in `longshotApi.ts`, mirroring
`longshot_wind_at` and `longshot_sway`), so change them together. Nothing
in it takes money or Bones in.

Bullseye (0249, `BullseyeScreen.tsx`) is archery on the same idea, for
families: a meadow seen from behind the shooting line (`BullseyeField.tsx`,
targets at `targetY()` through `project()`, families beside the line), the
arrow's flight drawn as a slow-motion chase behind it. The server flies
each arrow (`bullseye_fly`: drag a = k v^2, the sight mark from
`bullseye_mark`) and shares Long Shot's wind (`longshot_wind_at`); the app
mirrors `bullseye_sway` and `bullseye_balloon` (`bullseyeApi.ts`), so
change them together.

Hound Chess (0238, `ChessScreen.tsx`) is a board, but drawn like a field:
seen from behind your side through `perspective.ts` and `project()` (the
board on the ground with a small margin, the stand past the far end), the
pieces drawn as hounds standing on their squares and hit-tested before the
square under them. The server holds the rules (`chess_legal`, a PL/pgSQL
engine checked against the standard perft counts in test 128) and sends
the moves you may make; the app never decides what's legal.
In 3D (0380; Steve, Dec 2026: "Can we make Chess more 3D as well";
"ability to switch between Hound and Marble, build 3D Chess"): on a 1.3.0
build (`HAS_3D`) by default for a game (the puzzle keeps the 2D board), a 3D
switch in the header kept on the phone (`hound.chess.3d`), 2D before.
`chess3d/chessWorld.ts` (plain three.js behind `Chess3D.tsx`'s lazy
require): the board seen from behind your side in its frame on the grass,
files and ranks on the frame in the smooth font, the stand past the far end
(the clock sits over its top; `fit()` keeps the board between the clock and
the set's pill), fans who cheer a mate. Two sets (`chess3d/pieces.ts`), the
pill under the board kept on the phone (`hound.chess.set`): Hound (the 2D
hounds made solid: puppy pawns, leaping-hound knights, a doghouse rook, a
bishop's hat, gold crowns) on a wooden board, or Marble (turned pieces in
veined white and black marble, texKit's `marbleTex`, a carved horse's head)
on white and green marble. A move slides (a knight hops), a taken piece is
knocked off and tumbles, a pawn that promotes turns into its piece; resting
pieces are see-through with the 2D's tag over one of each kind. A tap is
read through the 3D camera (`pick()`: your piece hit, else the square under
the finger; theirs to take). Only the picture: the server decides every
move. `note_chess_view` keeps each person's view and set; Admin → Hound
Chess shows who plays in 3D, Hound or Marble (`admin_chess_view_overview`),
and How to play (`chess3d/howTo.tsx`, over the board in a game, 2D and 3D).

Punt, Pass & Kick (0297/0298, `FootballScreen.tsx`, kind `football`,
Global-first like the Shootout) has Breakaway built in. Each day: three
tries each at a punt (from your 35), a pass (10/25/40 yards) and a field
goal (30/40/50), stopping a meter twice (power, then aim; the server
decides the try, `football_try`; a punt rolls after it lands and
its spin slider, `SpinSlider`, trades carry for roll, 0300; the pass is a
play, receivers running routes while you stop the meters, drawn by
`components/football/passPlay.ts`; the field goal too, `kickPlay.ts`: snap,
hold, the lines and the rush, the kicker's steps, then the camera scales up
on the uprights (posts at the players' scale, `GOAL_BAR` / `GOAL_TOP`) to
show it through, off the post or wide, the officials signalling), and Breakaway runs
(`components/football/BreakawayRun.tsx`): a kickoff return through 12
tacklers in 5 lanes, seen from behind the runner, juke / spin / stiff-arm.
The phone plays the run live with `challenges/breakaway.ts` and the server
replays the inputs with `football_sim` (0298): the two are the same rules,
so change them together. The day's tacklers are seeded per challenge, day
and run, the same for everyone. Each event's best counts; an admin picks
which events a Global uses in Create (`football_setup_global` `events`: the
mix and match). The halves feed each other: a Breakaway TD is an extra try
that day; steps (or Move points) buy extra tries (1 per 2,500, up to 3), the
run's juice (15 + points / 200 yards) and more runs (2 + 1 per 5,000, up to
4); workouts today add spins, strength days stiff-arms (both stay on in a
Move points game, and each run starts with the full kit; Steve, Nov 2026,
while testing). Fields through
`components/football/FootballArt.tsx` (`FieldArt`, `Hound`, `Football`,
`at()` over `project()`).
In 3D, with a swipe (0482; Steve, Dec 2026: "update Punt, Pass, and Kick for
more interaction and maybe 3D ... I like the swiping of the dunk contest and
the 3pt shootout"; "Swipe as the default. Passing read the field and throw.
Sponsor on the posts and other places"; PK1-PK7 on the design canvas): on a
1.3.0 build (`HAS_3D`) by default, a 3D switch in the header kept on the
phone (`hound.ppk.3d`), 2D before; the Run tab (Breakaway) plays in
Breakaway's own 3D stadium, its engine and controls unchanged
(`breakaway/ppkRunView.ts` hands bkWorld the run with no blockers, bottles
or divers).
`football3d/ppkWorld.ts` (plain three.js behind `Ppk3D.tsx`'s lazy require,
mounted only while focused and active) is a light stadium: one live figure
(who kicks is the golfer pick's man or woman; a hound pick plays a man), the
rest posed once and baked into instanced squads (`three/bakeFigure.ts`, shared with Breakaway;
about 50-95 draws, Breakaway's was about 600), the field's stripes and lines
merged, blob shadows, half the crowd. Kick with: Swipe (the default, 3D only)
or Meter, kept on the phone (`hound.ppk.with`). Snap, then a ring closes on
the ball (the kick 1.25 s, the punt 1.4 s after the snap) and you flick up as
it goes green (Dunk's windows, 90 / 175 ms); how hard the flick ends is the
power, its direction the aim, early pulls left and late pushes right. The pass
has no depth to pick: the receivers run their routes (`passPlay.ts`, a ring on
each as his route ends, `routeEndS`) and the flick goes to the one it points
at. `football3d/rules.ts` reads the swipe into the meter's own power and
accuracy, so `football_try` scores both alike, and `guess` (the server's rules
without the noise) flies the ball at once until the answer comes; change them
together with 0298 / 0300. No flick by the end of the play: Snap again, no try
used. In 3D a punt's spin is three chips (`SPINS`). Each try keeps how it was
played (`football_tries.via`, `timing_ms`). The sponsor (surface `football`,
0482): "Presented by", the goalposts' pad and a banner under the crossbar
(`posts`), the far end zone (`endzone`), the big screen over the stand
(`screen`), sideline boards (`stand`), the golden ball (`gold_kick`: the
day's first try scores `football_config.gold_mult`, ×2), a box in the punt's
coffin corner (`box`: a punt that stops 88-99 aimed right, lateral 8+,
`box_mult` ×2), a visit from the game for `visit_tries` (1) more tries today
(`extra_try`, `football_sponsor_visit`, `sponsor_rewards` kind 'try', counted
in `football_allow`'s extras) and their message after the day's tries
(`finish`); `football_sponsor(challenge)` is the game's read. The board opens
over the game (`GameBoardKind` 'football'); How to play is
`football3d/howTo.tsx` ('ppk3d'). Admin's Punt, Pass & Kick card: swiped vs
meter, the timing, golden balls, box punts, visits, and the three numbers
(`admin_set_football_config`).

Kennel Lanes (0312/0313, `LanesScreen.tsx`, kind `bowling`, Global-first
like Punt, Pass & Kick; Steve, Dec 2026) is bowling, a game of 10 frames a
day, scored like the real thing. The lane is seen from behind your hound
at the line (`components/lanes/LaneArt.tsx`: lane inches, x from the
middle and y to the head pin at 720, through `L()` over `project()`), the
pins and the stand behind the far end; the camera pushes in on the pins
as the ball arrives. A Global's sponsor is on the sign over the pins,
painted on the lane and on the frames board on the wall, which shows
who's leading and their frames today (`lanes_state`'s `leader`, Steve's
ask). You drag sideways on the lane to move along the line (the board),
then swipe the ball up the lane itself (`components/FlickSurface.tsx`,
Steve: "use my finger on the game screen itself"; the ball follows your
finger with a trail; `challenges/lanesSwipe.ts`: the swipe is read on the
lane, through the view that draws it (`challenges/lanesAim.ts`: the 3D
camera at the line, `restCamera3D`, the same place as Lane3D's CameraRig,
or LaneArt's project()), and the ball finishes where the line reaches the
pins, hook included (`aimToFinish`, the same formula as `lanes_lane`:
change them together); its path shows in yellow while you drag; a bow
under 6% is straight, the speed is the swipe's fastest moment; Steve,
Dec 2026: "the line I draw and the ball doesn't go that way") or use the meters
("Roll with", kept on the phone). The server rolls it (`lanes_roll` → `lanes_lane`, then
`lanes_deck`: a small physics run of the ball and the pins, so the pocket
carries and the nose leaves splits) and the app only plays the result
back. Move points open the frames (3, then 1 per 1,000); 1,500 strength
Move points is the heavy ball, 1,500 cardio a steady hand. The week adds
every day's game, or the best N days (`lanes_games.best_days`, Create's
"Best 3 of 7"). Admin → Overview → Games → Kennel Lanes.
Sounds (Steve, Dec 2026; synthesized, `assets/sounds/lanes_*.m4a` through
`playSound`, so Hound's sound setting turns them off): the roll or a
gutter ball as the replay starts, the pins' crash (small, mid, big by the
count) when the ball reaches them, then the party horn for a strike or the
pop for a spare; timed in LanesScreen from the roll, 2D and 3D alike.
In 3D (Steve, Dec 2026; mock-up
claude.ai/artifact/Pn4mAQQ6XKAjaz2ntDr9Gi): on every 1.3.0 build (`HAS_3D`;
staging first, then everyone: "turn on 3D bowling for everyone on 1.3.0"),
3D by default; a "3D" switch in the header, kept on the phone, goes back to
2D. 3D swaps LaneArt for `components/lanes/Lane3D.tsx` (React
Three Fiber, loaded by a lazy require). It takes LaneArt's props as they
are, so the server's roll plays back the same way: inches become feet,
+ right is -X; your hound stands left of its line with the ball on it, the
camera over its shoulder, then riding the ball, then in on the pins
(`zoom`). The frames board and the sign are on the wall over the pins in
LED dots (`components/lanes/ledBoard.ts`: a 5×7 font painted into a
texture, since a phone's 3D scene can't draw text; boards and LED signs
keep the dots, and a painted sign, a banner or a flag takes `smooth`, the
same layout drawn as rounded strokes with soft edges, `SMOOTH_PX` texels a
dot, filtered with mipmaps by `ledTexture`; Steve, Dec 2026: "make the
numbers not look so block-y"; the Range's flags, wall signs and balloon
banner, Golf's sponsor boards and H-O-R-S-E's billboard). Three looks (Steve:
"lighter colors ... more fun"), a pill beside 3D, kept on the phone: Day
(bright, the default), Fun (candy colours) and Night (the dark alley);
`LOOKS` in Lane3D.tsx. Borders, so the looks don't run together (Steve):
the 3D lane sits in a rounded frame like the score sheet, the alley has
side walls and trim in the look's colour, the scoreboard a bezel, and the
pins, ball and hound an outline (`Hull`, the shape a little bigger seen
from inside). The lane is real boards (Steve, Dec 2026, texturing the 3D games):
texKit's `boardsTint`, 39 maple boards across with grain and joints, light so
each look's colour tints it, one tile 15 ft along (`useWood`: the lane, the pin
deck, the approach and the lanes either side), and the side walls have
cinderblock relief (only `block`'s normal map, so a look keeps its colour);
only the picture, so a running Global plays the same.

Ramp Roll (0312/0314, `RampRollScreen.tsx`, kind `ramproll`, Global-first)
is an arcade lane with a ring target: nine balls a game, grabbed and
flicked up the lane itself (`FlickSurface`, `flickToRoll`: read on the lane
through `rampView` and `unproject()`, where your line crosses the hop is
where the ball does, and the column it lands in shows while you drag; the
same fix as Kennel Lanes', Dec 2026) or rolled with
the meters. The lane goes through
`project()` up to the hop; the target stands behind it in the server's own
numbers (u across, v up; `components/ramp/RampArt.tsx`'s `RINGS` and
`POCKETS` mirror `ramp_land`, so change them together). One game a day is
free, then 1 per 1,500 Move points up to 3, and the day's best game
counts; cardio Move points earn a hot ball (×2), strength a big ball, one
of each a game. Every ball pays Paw Coins (points / 10) into the Prize
Counter's wallet (0243, the one Paw Slots fills): nothing in it takes
Bones or money in. Admin → Overview → Games → Ramp Roll.
Anyone can make one (0345, Steve, Dec 2026: "build Ramp Roll 3D into the
app as both global and regular challenge"): Create → Play it yourself,
with friends (from a day) or as a community challenge
(`publish_community_challenge` takes 'ramproll'); a trigger on `challenges`
(`ramp_on_create`) sets a non-Global one up as it's made (no Bones prizes,
Move points on), and Paw Coins come with a Global only, so a game anyone
can make can't print them. At the end `settle_challenge_score_core` ranks
Ramp Roll by its board (35 / 25 / 15, 5 for rolling), and a non-Global's
places and push come from `ramp_pay`. A ball the server lands past the
board's edge (|u| > 0.88) bounces off the side wall, mirrored, and scores
where it ends up (`ramp_land`'s `wall`). In 3D on a 1.3.0 build (`HAS_3D`,
a 3D switch kept on the phone; mock-up
claude.ai/artifact/VTRzGvYgVKAkmHqV7yyHZ3): a skee-ball cabinet in a night
arcade (`components/ramp/rampWorld.ts` behind `Ramp3D.tsx`'s lazy require),
your hound beside the lane, the rings and pockets the server's
(`rampTarget.ts`, shared with RampArt), the flick read through the 3D
camera with the column it lands in drawn while you drag, and the replay
rolling at the flick's speed from the start over the hop (`ramp3dGeom.ts`:
`ramp3DProjector`, `ball3DAt`; rampWorld's resting camera is `REST_POS` /
`REST_LOOK`, so change them together). The live landing marker (Steve, Dec 2026, a
recording: "it's really hard to see and the game mechanics doesn't match my
angle"): while you drag, the ball's path runs up the lane, over the hop and
onto the board, and a marker sits where it will land, labelled with the ring
("40", "Too soft"), its ellipse the server's wobble, and that ring lights up
in 3D (`RampView.aimRing`). It's the server's rule before its wobble
(`rampAim` in `components/ramp/rampTarget.ts`, mirroring `ramp_land`: change
them together; `aim3D` in ramp3dGeom.ts, FlickSurface's `target`), so swipe
harder and it climbs, angle it and it slides, let go on your ring. The 3D
camera is up and closer (your target about half the view, the ball a fifth
of the way up, `READY` near the hop), the cabinets either side are dim, and
under the lane is one row (Flick / Meters, the perks, the coins) with no
repeated instruction.

Putt-Putt (0330/0331, `PuttPuttScreen.tsx`, kind `puttputt`, Global-first;
Steve, Dec 2026: "a Putt-putt global game for 7 days - 18 holes (3 holes a
day - switch for unlimited)"; mock-up's Putt-Putt board,
claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9) is mini golf in 3D only, on a
1.3.0 build (`HAS_3D`; Steve: "I want this to be the incentive to upgrade
to 1.3.0"): older builds see the board and Update Hound (`openStoreForUpdate`
in `updates/versionGate.tsx`), and no turns in Up next. A 2D version may
follow. 18 holes in six themes of three (Backyard, Park, Beach, Snow, Farm,
the Kennel at night), par 51, played in order. The course lives on the
server only (`putt_course()`): x across, z up the course, an outline (the
felt and its rails), walls, bumpers, sand / mud, water, slopes, tunnels, a
windmill and props; the app draws whatever hole `putt_state` sends
(`src/puttPutt/puttWorld.ts`, plain three.js behind `PuttPutt3D.tsx`'s lazy
require). The server rolls every putt (`putt_sim`: 120 steps a second,
angle and power, and the windmill's phase as the phone showed it) and
returns the path at 20 a second; the phone only plays it back. Drag back
from anywhere like a slingshot; ⟲ ⟳ turn the view, and Above looks down
on the ball and up the hole (kept for the next hole; Steve, Dec 2026: the
ball hid under hole 2's Doghouse). Looking without putting (Steve, Dec 2026,
on the Bone Tube: "When I click on the putting surface, it starts to draw a
line and then I cant lift my finger or it putts the ball. I just wanted to
look around"): a hole's first time on the phone starts with a 3.5 s flyover
(the whole hole, its special part with a line about it, the cup, back to the
ball; `flyover()` in puttWorld.ts, `FEATURE_WORDS`; a tap skips it, ✈ plays
it again, `hound.putt.flown.<challenge>` keeps the holes flown, so a running
game gets it from its next hole); Look around (it was Whole hole) is the
whole hole where a drag moves the view and a pinch zooms (`lookPan`,
`lookZoom`) and nothing putts; and while aiming a circle sits where the
finger went down: let go in it and there's no putt (`CANCEL_PX`, 44; Golf's
slingshot putt has the same, `SLING_CANCEL_PX`). Only the picture. A building between the camera and the
ball fades. Fading a material that was drawn solid needs `needsUpdate`
(three builds a solid one with its alpha fixed at 1), or it stays solid. Surfaces have texture (texKit's tinted surfaces, in meters):
grass, sand or snow on the ground by the theme's colour, carpet on the felt
(its UVs are the shape's own meters) and the slopes, wooden rails (`boxUV`, the
grain one size whatever a rail's length), sand or mud, and ponds whose
ripples drift. The first hole each day is
free and every 2,000 Move points opens another (`putt_games.per_hole`), 3
a day, or no cap with Unlimited (`putt_games.unlimited`, Create's switch).
6 is the most on a hole, water is +1 and back, Back to the tee +1. The
board is to par over holes finished; at the end every unfinished hole
counts 6. 25 Bones a hole in one at the end with the places. A new hole
must be solvable: check it with a search over aims and strengths before
adding it, and keep the cup off the straight line from the tee on straight
holes (a hard putt lips, comes back off the end rail and drops). Admin →
Overview → Games → Putt-Putt (`admin_putt_overview`: each hole's average
against par).
Anyone can make one (0335, Steve, Dec 2026: "Putt-Putt should be a
challenge that any one can create, whether community based or friend"):
Create → Play it yourself, with friends (from 2 days) or as a community
challenge (from 3; `publish_community_challenge` takes 'puttputt'). A
trigger on `challenges` (`putt_on_create`) sets up a non-Global one as it's
made, so the creator can join at once: no Bones prizes, Move points on, and
Unlimited when it's under 6 days; `putt_setup` is the creator's 3 a day or
Unlimited, until a friend has putted. At the end
`settle_challenge_score_core` ranks Putt-Putt by its board (35 / 25 / 15,
5 for playing), and a non-Global's places and push come from `putt_pay`.
Create's community picker now shows only `COMMUNITY_KINDS`, the server's list.
The Party course (0446; Steve, Dec 2026, after Puttshack's holes: "Party
course should be the option like Extreme and half the holes should be novelty
items", "A tube ace should pay the same", "For global, sponsors should be on
each hole. With maybe do-over by clicking their link", "Let's keep it 18 holes
only", "One sponsor does all"; PS1-PS7 on the design canvas): Create's Course,
Classic or Party (`putt_games.party`, `putt_set_party` right after it's made:
its maker, an admin for a Global, before anyone else putts). Party swaps every
even hole for a novelty hole of the same theme and par (`putt_party_holes()`,
`putt_party_course()`, read through `putt_course_of` / `putt_hole_of`; still
par 51, the odd holes Classic's): 2 Doghouse Doors (three tunnels), 4 The
Goalie (`movers`), 6 Hydrant (a slope on for part of each turn: `duty`,
`off`), 8 Water Bowls (a `jumps` ramp over water into `bowls`: the bowl is the
score, back 1, middle 2, front 3, its `add`), 10 Ski Jump, 12 Bone Tube
(`tubes`: in under `hi` m/s is a hole in one, an ace like any), 14 Leash Belt
(a `belt` slope), 16 Pin Alley, 18 Pinball Alley (a bumper's 4th number, its
kick, and a secret tunnel). `putt_sim` rolls them all (0331's for every Classic
hole, test 206 holds it); the hole's clock is the windmill's phase sent with
the putt, so the goalie and the hydrant are where the phone showed them
(`puttWorld.ts`'s `clock` and `CYCLE`, and playback follows the putt's own
phase). A new novelty is checked solvable like any hole. A Party game's putt
needs this app (`putt_stroke`'s `p_v` 2, `PUTT_COURSE_V`): an older one is asked
to update. A Global's sponsor is on every hole (`putt_state`'s `sponsor`: a
board past the far rail, the flag and the goalie's shirt in their colour,
"presented by" on the strip; seen counts as 'course'), and after a putt that
didn't drop, "Visit <sponsor> & do that putt over" opens their page and takes it
back (`putt_redo`: the stroke and water's penalty off, the ball where it was;
`putt_config.redos`, 2 a course; never after it drops or is picked up; a tap
counts as 'hole'). Each novelty hole says what it does as you reach it
(`NOVELTY_LINES`), and the Party course has its own How to play
(`PUTT_PARTY_HOW_TO`). Admin's Putt-Putt card: the holes table is Classic
games', and the Party course has its own (games, players, each novelty hole,
tube aces, jumps, bowls, do-overs).
Create's "Pick the game" is found by search and filters, not scrolled
(Steve, Dec 2026: "clicking New Challenge is a daunting task, there's over
20 options ... only display ones that they search for and have enough
bones for"; option A of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): a
search (name, lines and search words), Who's playing (Just me, Me + 1, A
group, Teams) and What kind (Races, Sports, Board & casino, Habits, 3D),
one chip each, tap again to clear; while either is on the list is flat,
with a count. "Ready to start only" (on by default) hides games locked by
Bones earned, with the next one to open and Show under the list. Who and
what each game is, and extra search words, are `create/pickFilters.ts`
(`WHO`, `WHAT`, `WORDS`): a new game joins them.
The 3D games (`THREE_D_KINDS` in `discover/discoverCatalog.ts`: Golf,
Putt-Putt, Ramp Roll, Hound Pinball, Hound Range, Kennel Lanes, the Shootout, Breakaway, the Derby, Baseball, H-O-R-S-E, Hound Chess, the 3-Point Contest, Hound Dunk, Hound Craps and Punt, Pass & Kick) have a "3D"
tag and a filter (Steve, Dec 2026: "We should have a filter on new
challenges for 3D challenges"): the 3D switch beside Discover's (the Join
tab's) search, for Open to join and Start your own, and a 3D chip first in
Create's "Pick the game" chips. A game that gets a 3D view joins the set.

Breakaway (0333/0334, `BreakawayScreen.tsx`, kind `breakaway`, Global-first;
Steve, Dec 2026: "Let's build Breakaway next as a standalone challenge") is
Punt, Pass & Kick's kickoff return as a game of its own (PPK's own run,
`challenges/breakaway.ts` and `football_sim`, stays as it was). 70 yards, 5
lanes, 12 tacklers (about a third dive low: a ring under them), 5 water
bottles and two gold blockers in lanes 1 and 3, seeded per challenge, day
and run (`breakaway_field`). Moves: juke L / R, Spin (beats anyone in the
next 2 yards), Hurdle (clears a diver in the next yard; swipe up); a
tackler met in your lane is taken by a fresh blocker in that lane, else a
spin, a hurdle (a diver), a stiff-arm (one standing), else you're down.
The phone plays it live (`breakaway/useBkRun.ts` over
`challenges/breakawayRun.ts`) and the server plays the moves again
(`breakaway_sim`): the same rules, so change them together. Juice (Steve:
"someone with less move points, still have an option to get a good
score"): 30 yards + 1 a 250 Move points, up to 70, plus 8 a bottle and 4
a tackler beaten, so a run with no Move points can still score (a solver
found a touchdown on every test field at 0 Move points). 2 runs a day, +1
per 5,000 Move points, up to 4; spins from cardio Move points, stiff-arms
from strength, hurdles from all. A day counts its best run (yards, +20 a
TD); the board adds the days. All those numbers are Admin's
(`breakaway_config`, Admin → Overview → Games → Breakaway; each run keeps
the numbers it was played with). Prizes 500/300/200, 100 for 4th-10th, 10
Bones a touchdown. Every build plays it: 3D on 1.3.0 (`HAS_3D`, the 3D
switch kept on the phone; `breakaway/bkWorld.ts`, plain three.js behind
`Breakaway3D.tsx`'s lazy require: the stadium, the big screen in dots),
2D before (`breakaway/BkField2D.tsx`, FootballArt through `project()`).
The 3D stadium has texture (texKit's tinted surfaces): grass grain on the
striped turf, rows of seats in the stands (`boxUV`) and a padded wall along
each sideline; only the picture.
Rules v2 (0465; Steve, Dec 2026: "make the characters more realistic
(similar to the man/woman in craps/dunk/3pt) ... widen the field a bit and
maybe a lateral pass"; Bk1-Bk5 on the design canvas): a game keeps the rules
it was made with (`breakaway_games.v`: games before 0465 are 1, new ones 2),
and `rulesFor(v)` in breakawayRun.ts / `breakaway_field2` and
`breakaway_sim2` on the server are v2's: 7 lanes (start in lane 3, blockers
in 2 and 4), 16 tacklers and 7 bottles (a bot's touchdowns at 0 Move points
stay about v1's), and the pitch ('P', swipe down or Pitch): the ball goes
two lanes over to your trailer, toward the side with fewer tacklers in the
next 6 yards (`pitchSide`, the server's the same: change them together),
for `pitch_yards` (3) of juice; `pitch_free` (1) a run, +1 per `pitch_per`
(5,000) Move points up to `pitch_max` (2), all Admin's. Each run keeps its v,
pitches and pitch yards. The phone must have the v2 rules before a v2 game
is made (publish the update before running 0465). The players are people
(bkWorld.ts: golfer3d.ts's `makeDunker` in a helmet, face mask and pads;
tacklers red, blockers gold, the trailer in your colour, who has the ball
after a pitch), the runner by the golfer pick (`GolferPicker
game="breakaway"`: your hound with the ball in its mouth, or a man or a
woman). To keep it fast on a phone (Steve, Dec 2026: the
screen went slow after the people came in, ~600 draws a frame) the tacklers
and blockers are baked, a figure per look and pose, and drawn as one
instanced mesh a pose (`three/bakeFigure.ts`: `bakeFigure`, `Squad`,
`dressFootball`, shared with Punt, Pass & Kick in 3D; only your runner and
the trailer are live figures), the stadium is merged into a mesh a material
(`mergeByMaterial`), the blobs and bottles are a draw each, there's no
shadow map (everyone has a blob), the crowd's heads are instanced (7 draws)
and only their heights change, every other frame, players over 30 yards
ahead are hidden, and the GL view lives only while Breakaway is on screen
and Hound is in front (as the yard's); about 90 draws a frame. A new pose
for a tackler or blocker is a new entry in `TACKLER_POSES` /
`BLOCKER_POSES`; How to play is version 2 for a v2 game.

Hound Pinball (0352/0353, `PinballScreen.tsx`, kind `pinball`, Global-first,
then anyone's game like Ramp Roll; Steve, Dec 2026: "a 3D interactive
pinball game, where the first ball is free for everyone to use, then balls
are added by move points"; mock-up's pinball row,
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY) is a real pinball table, 3D
only on a 1.3.0 build (`HAS_3D`; Steve: "Only 3D right now"): older builds
see the board and Update Hound. The table and its rules are ONE file,
`supabase/functions/pinball-check/pinballSim.ts`, in the function's own
folder so it deploys from the dashboard too (re-exported by
`src/pinball/sim.ts`): inches, x across (the shooter lane 18.6 to 20), y up
(the drain 0, the top 42), 120 ticks a second, only + - * / and Math.sqrt
(`sinT`, a fixed generator), so the phone and the server get the same ball;
a change there bumps `PB_VERSION`. The phone plays the ball live
(`pinball/game.ts`: every flip, launch and nudge kept with its tick) and
sends the inputs and score to `pinball_ball_finish`, which checks the time
and the points it could make, keeps the score, and asks the `pinball-check`
Edge Function (pg_net) to replay it; `pinball_check_result` keeps the
replay's score when it's lower ('fixed'). A ball left open is lost at the
next start. 3 free balls a day (`pinball_config.free_balls`, 0354; Steve,
Dec 2026: "this is pretty fun, let's give 3 free balls"), +1 per 1,500 Move
points, up to 7 (`max_balls`); per ball a
Ball save (20 s, your hound on the apron guards the drain) from 1,500
cardio Move points and 2 nudges (3 at twice it) from strength: all
`pinball_config`, Admin's. H-O-U-N-D's lanes (a flip moves the lit letters)
start multiball, 3 Fetch ramps light the Jackpot, the dog house lights a
letter, the three bone drop targets raise the bonus. A day counts its best
ball or all its balls (`pinball_games.day_score`, the creator's pick in
Create; `pinball_setup` until a friend has played). A Global's balls pay
Paw Coins (score / 2,000) and its prizes add 10 Bones a Jackpot. Table
looks are each person's own, bought for Bones (`pinball_shop`, `_buy`,
`_equip`; the Tables button): The Kennel free, Dog Park and Beach Day 400,
Snow Day 600, Moon Night 800, the holiday table free while a holiday theme
shows; every look is the same shapes (`LOOKS` in `pinball/pinballWorld.ts`,
plain three.js behind `Pinball3D.tsx`'s lazy require; `PinballArt.tsx`
draws the same table in 2D for the card and Today). Touch the left or right
half of the table to flip (raw touches, so two thumbs work), hold Launch to
pull the plunger. Sounds: `assets/sounds/pinball_*.m4a`
(`scripts/sounds/make_pinball_sounds.py`). The camera holds still on the
whole table (following the ball pushed the flippers off a phone's screen).
The phone plays the table at `pinball_config.speed` of real time (0.75; Steve:
"ball seemed to shoot up pretty fast": the table is a real one's size and
speed, too fast on a 3-inch picture): only the ticks a second change
(`PinballGame`'s `speed`), so the rules and the replay don't. One on one
(Steve: "can pinball also be a 1 on 1 game"): Create's "Who's playing" (1 on
1 limits it to one friend; Pinball is listed under One on one too, and
starts as 1 on 1 from there), and with two players the card shows them head
to head (`HeadToHead` in `PinballCard.tsx`). The Hound stopper (rules version 2,
0354; Steve: "bonuses which may pull up the Hound as a stopper, based on
certain point totals or positions over time"): your hound rises between the
flippers and bats back a ball going down the middle, 8 s every 20,000
points and 6 s for every 10 s the ball spends in the top half: Admin's
numbers (`pinball_config.hound_*`; Steve: "15 and 12 seconds seems like a
lot"), handed to each ball as it starts and kept with it
(`pinball_balls.hound`, `PbOpts.hound`), so a change never alters a ball
already played; a ball keeps the rules version it was played with too
(`pinball_balls.v`), and pinball-check leaves an older one be. The
kickbacks (rules version 3; Steve, Dec 2026: "the ball seems to drop out
of play often": two lost balls in three went down an outlane): a lit paw
at the foot of each outlane fires a ball back up it once; both are lit as
a ball starts and spelling H-O-U-N-D relights one (a bot's ball lasts 35 s
on average, from 14.5; relighting both on the bone targets made it 83). The
plunger has a spring that squeezes as Launch is held (`setCharge`), and the
camera fits the whole table to any screen, the shooter lane included
(`fit()` in pinballWorld.ts): on a tall phone it looks down more steeply
(39° to `MAX_TILT`, 56°) so the table fills the height as well as the width,
and the picture is centred with a lens shift (`setViewOffset`) rather than
leaving a band at one end (Steve, Dec 2026: "make this fit more of the
screen and still keep everything intact"); its corners are the frame and the
apron's front, the back of the frame and the scoreboard's top. Admin → Overview → Games → Hound
Pinball (`admin_pinball_overview`: balls, Move-point balls, Jackpots, the
replays agreed / lowered / waiting, the looks bought; the numbers to change).

Hound Range (0364/0365, `HoundRangeScreen.tsx`, kind `range`, Global-first
and anyone's game like Ramp Roll and Pinball; Steve, Dec 2026: "a Top-Golf
style Global Challenge, especially since I may want to get sponsorships for
this"; "Hound Range should be open to friends as well"; mock-ups Range1-5 on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY; never the other company's name or
look) is a target driving range: seven ringed targets from 25 to 200 yards
(`range_targets()`, the server's; the app draws whatever `range_state`
sends). Pick a club (Wedge 25-75, Iron 75-160, Driver 150-210), drag on the
range to where the ball should stop, hold Swing and let go in the green
(timing -100..100, within 12). The server flies it (`range_fly`: short and
hooked or pushed off the green, a seeded wobble per ball, more at a club's
top, the day's wind `range_wind`, then a roll) and scores where it stops:
bull ×3, middle ×2, outer ×1. A new game each day, the same for everyone
(`range_games.rotation`): Target Points, Around the Range, Closest to the
Lit Target, Long Bomb. In Closest to the Lit Target a new target lights after every
ball, never the same twice in a row, in the same order for everyone (0412,
`range_lit_at`; Steve, Dec 2026: "this is not fun. the lit target doesnt
move... 4 times in a row, 125"). 6 free balls a day, +2 per 1,500 Move points, up to
18 (`range_config`, Admin's); strength Move points give Power (+10 yards up
top), cardio Steady (less wobble). Today's bucket is every ball hit today,
the board adds the days. One golden ball a day (×3). Bays: up to 4 friends
(each a friend of its maker) ranked together. A Global pays Paw Coins
(points / 10) and Bones by place; a friends' or community game places only
(`range_pay`, `settle_challenge_score_core`). A drag is read through the view
that draws it: 2D `rangeGeom.ts`'s `rangeView` / `unP` over `project()`,
3D the same resting camera (`restPose`, `restCam`, `unproject3D`), so
change them together with rangeWorld.ts. 3D on 1.3.0 (`HAS_3D`, a 3D switch
kept on the phone; `range/rangeWorld.ts` behind `Range3D.tsx`'s lazy
require), 2D before (`RangeArt`). The 3D range is the flagship (Steve: "good
depth for the holes, and maybe some texture"; "the most realistic
challenge"): the targets are bowls sunk into the grass (the fairway has a
hole for each; `bowlY`, a lip, the rings down the slopes to a cup and a
flagstick), textures made on the phone (`range/rangeTex.ts`: mown grass,
turf, the mat, net mesh, panels), real grass blades up close (one
InstancedMesh swaying in its shader), a sky dome, hills and trees. Ground or
Upper deck (Steve: "an option of shooting from the ground level or an
elevated level"; `RangeLevel`, kept on the phone; the upper deck is the
default, Steve: "make upper deck the default"): only the picture, the
server's ball is the same. Admin → Overview → Games → Hound Range
(`admin_range_overview`, the numbers to change). Its controls are Golf's
(Steve, Dec 2026: "the mechanics are inverse from other games ... the
distance should dictate the club, similar to the Golf challenge"; see
"Similar games play the same"): pull down anywhere on the range, farther for
longer, sideways to aim; the caddie picks the club (`caddiePick`), a tapped
club is yours for one shot; Swing, then Hit in the middle. The golfer swings
first and the ball leaves `SWING_LEAD` (250 ms) in, as in Golf 3D.
Distances (Steve, Dec 2026: "i cannot see the distance markers ... add
distance on the sides"): a line across the grass every 25 yards (the 50s
stronger), the yards labelled down the right screen edge level with them
(one side: Steve, "both sides ... crowds it up")
(`yardRuler` in HoundRangeScreen, through the 3D resting camera or the 2D
view; at rest only, far ones dropped where they'd crowd), and the target
flags grow with distance from the camera, up to 4x, like Golf's pin.
Less on screen (Steve, Dec 2026: "too much data/words around the screen"):
the rule is under the game's name in full, on two lines if need be
(`GAME_LINE`; Steve, Dec 2026: the short form, cut off, left "Around the
Range" unexplained and he scored nothing), the target that scores now is a
pill over the range while you line up ("Next: the 25 · only it scores",
"Lit: the 100"), a ball on the wrong one says so ("On the 50, but only the
25 scores now", `hitLine`'s `aroundOn`), and each new day's game is a card
over the range before the first pull (`DayCard`, kept on the phone per
challenge and day: "for a new day or new rules, should be something on the
first shot of the new day"), the wind, Deck
/ Ground and who swings are one row at the top right (the last two at rest
only), and the aim is a small line at the top left while you pull. The
"pull down" hint shows until this phone has pulled once (`hound.range.pulled`;
Steve: "After the first hole, I know to pull down"). The bay's partitions are
waist high and short so the field shows past them (`PART_H` in rangeWorld.ts),
and while a finger is down the 3D camera rises and moves in toward the spot
(`RangeView3D.aiming`; Steve: "zoom in, a little, while aiming"), easing back
for the swing; the drag is Golf's pull, not read through the camera, so it
can move. The flags are dark yards on white framed in the target's colour,
tight round the number (`drawFlag` in ledBoard.ts).
The bay building has texture (texKit; Steve, Dec 2026): wooden partitions
under padded caps, a concrete deck and pillars, a padded fascia, leaves and
bark on the trees, grass on the hills; and a hitting mat on the rubber, a
strip of bristly turf the tee stands in (Steve: "a little textured mat, like
on driving ranges").

Who swings in 3D golf (0366; Steve, Dec 2026: "some users want a more
human-centric experience potential with the club moving as well - can we
modify Putt-putt, Hound Range and Golf to allow a selection"; "if we going
to a guy, we should also have a woman with a cap"): your hound (everyone
starts there), a man or a woman, each in a cap, with a skin tone of five.
One choice for all three games, kept on the phone (`three/golferPref.ts`,
`useGolfer`), picked from the pill over the game's view (`GolferPicker`, "Hound ▾"; in
Golf it stays while a shot is lined up and hides only while a finger is
down, Steve, Dec 2026: "I cannot select the man or woman") and
noted for Admin (`note_golfer`; Admin → Overview → Games → Who swings in 3D
golf, `admin_golfer_overview`). Only the picture. The figures are
`three/golfer3d.ts` (`makeGolfer(tone, 'man' | 'woman')`): one unit tall,
facing +z with the ball at `reachFor(club)` and the target to their left,
so a world stands them beside the ball like its hound and scales them to a
person's height (1.95 yards in Golf and Hound Range, 1.8 in Putt-Putt). The
club swings in a real swing plane (a pivot between the shoulders pointed at
the ball; the arms and club turn about it, the wrists hinge, the shoulders
and hips turn, the head stays down past impact): `pose(phase)`, address 0,
top 0.42, impact 0.58, finish 1, a putt a pendulum; impact as the ball
leaves. The hounds' clubs follow the same curve (`clubAngle`).

The Hound Shootout and Golf in 3D (Steve, Dec 2026: "Let's do Shootout and
Golf in 3D"; mock-ups on claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9): on a
1.3.0 build (`HAS_3D`) by default, a 3D switch in the header kept on the
phone, 2D before; no server change, the server decides every kick and shot
as before. Your hound in both is `three/hound3d.ts` (Fetch Trail's slim
model in its Kennel look; `disposeTree` frees a world). The Shootout
(`shootout/shootWorld.ts` behind `Shootout3D.tsx`'s lazy require): seen from
behind your hound at the spot, the keeper in the sponsor's shirt, the
sponsor's boards in LED dots, a net that ripples. You swipe the ball itself
(`shootout/shoot3d.ts`: the direction is where, the length how high, the
speed at the end the power around the server's green, and the
follow-through bends it, Steve: "a way to bend the kick with a
follow-through"); "Kick with" switches to the meter (the six spots over the
goal, placed where the world says the goal is). Either way `shootout_kick`
gets the zone, the power and the curl; the spot in the zone is only the
picture. A curled kick is harder to save (0340, Steve: "A CURLED kick
should be harder to save"): `p_curl` -100..100 (under 25 is straight),
bent into the corner it's aimed at it takes up to 0.25 off the keeper's
save chance, and any curl narrows the green up to 15%
(`shootout_curl_width`, mirrored by `curlWidth` in shootoutApi.ts: change
them together). The meter (2D on every build, and Kick with: Meter) has
Bend: left, none, right (±80). Replay is the last goal or save in slow motion from beside the
goal. The Shootout's surfaces have texture (texKit's tinted surfaces, in
metres): grass grain on the pitch's mown stripes and the hills, padding on
the wall behind the boards, rows of seats in the stand, concrete light poles.
Golf (`golf3d/golfWorld.ts` behind `Golf3D.tsx`, which takes
GolfHole's props): the server's hole in yards (d is +z, lat is -x), the
camera behind the ball looking at the pin, riding behind it in flight
(Steve: "I want the camera to follow the ball") and down low within 30
yards. A full shot lands and bounces like Hound Range's (Steve, Dec 2026:
"in Hound Range the ball bounces like a real shot, can we add that to the
regular Golf game"; `golf3d/shotPath.ts`): up a little faster than it comes
down, two hops, then the roll out the server gave it (`golf_flight`'s 6% on
the fairway, 3% on the green, none in the rough, the shot's `lie` passed on
the flight); a bunker, water or the cup takes it as it lands. The swing is
the same; putting in 3D is Putt-Putt's (Steve: "for
putting in Golf, we can follow the putt-putt mechanics"): drag back like a
slingshot (`slingPutt` in GolfPlayScreen: the direction the line, the
length the strength over `puttRange`), with Putt-Putt's power bar on the
course while you pull (green, yellow, red, a gold tick at the cup), and
letting go putts it, as in Putt-Putt (Steve, Dec 2026: "pull back on the
screen and the power bar is visible like putt-putt"); sliding back to where
the finger went down calls it off, so a slip isn't a stroke; no pace meter
or drop band. A holed shot drops in like Putt-Putt's (`GolfFlight.holed`:
the ball runs to the middle of the cup and sinks out of sight, the 3D camera
down low by the cup, then the banner; 2D shrinks it into the cup), with
Putt-Putt's sounds (pop, a hole in one's party, picked up's womp). The hole has land (Steve: "the hole
should be more 3D"): `ground(d, lat)` in golfWorld.ts, only the picture
(the server's hole is flat): rolls, mounds rising off the fairway, hills
past out of bounds (a beach on a links' sea side), an uphill or downhill
tilt, a raised tee, the green a plateau tilted to its break, sunk bunkers
with lips, water in a hollow; the ball, hound, pin, dots and camera all
stand on it (`at()` and `gy()` are ground-relative). The pin is drawn bigger
from afar (up to 7x) and the aim dots keep one size on screen (Steve: "The
flag is too hard to see", "the yellow line is also thick"). Both have How to play (`shootout/howTo.tsx`, `golf3d/howTo.tsx`).
Golf 3D's hole map (Steve, Dec 2026: "what happened to the mini-map that
shows the length of the course, right now I'm not sure what I'm looking
at"): the 3D camera stands behind the ball, so the hole from above sits in
the corner (`components/GolfHoleMap.tsx`: the fairway along its bend,
hazards, out of bounds, the green and pin, a tick every 100 yards, your ball
and where the shot you've lined up lands; tap it to make it big). The 2D
hole frames the whole hole itself, so it has none.
While a finger is down lining up a full shot, the 3D camera rises and goes out
over where it will land, looking down on it, and eases back behind the ball
when the finger lifts (Steve, Dec 2026: "make it like Hound Range where the
camera follows the aiming ... it's hard to see if it's water or sand traps on
the mini-map"; `aiming` on `GolfView`, from GolfPlayScreen's `dragging`); the
landing ring is drawn over water and sand (`depthTest` off), and the map's
hazards have an edge in a darker shade so water and sand tell apart.

Extreme Golf (0401; Steve, Dec 2026: "an Extreme Golf challenge. Based on the
same Golf (it may even be an option when creating a new challenge), but with
crazy weather and high winds and obstacles"; "Build Extreme Golf as drawn, all
three weather types. Rewards are extra bones for Global placement"; the Extreme
Golf row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY) is Golf with Create's
Conditions: Extreme (`golf_games.extreme`, `golf_set_extreme` right after the
setup, before anyone swings; friends', community and Globals). The same course
and swing, harder, and Normal Golf untouched (`golf_flight`'s `p_ex` is null
for it):
- Wind 15 to 35 mph from any side (`golf_extreme_wind`; 'wind' weather 5 more),
  gusting before every swing by the hole's swing number (± 6 mph, ± 25°, the
  same for everyone on that swing), and blowing along the hole too: deg 0 is
  behind you, a tail wind carries 0.4% a mph farther, a head wind 0.6% a mph
  shorter (`golf_flight`; the app's `windCarry` / `playsLike` in
  `challenges/golf.ts` mirror it: change them together). The landing marker
  leaves the wind out, as for crosswind; the chips say what the pin plays like
  ("· plays 196") and the pull says how far it goes in this wind. When the
  wind changes after a shot, "Gust! Now 34 mph from the right" for 4 s.
- Weather each day, hole by hole (`golf_extreme_weather`, the same for
  everyone): storm (half the roll, `golf_extreme_roll`), snow (no roll), fog
  (the 3D view and the map hide the pin past 150 yards) or high wind. Drawn by
  golfWorld.ts (rain, lightning, snow, fog, swaying trees) and GolfHole.tsx
  (an overlay); the map's `fog`.
- More to clear (`golf_extreme_hole`, the same every day, served through
  `golf_hole_of` to `golf_view`, `golf_strike`, `golf_shot` and
  `golf_play_walks`): fairways a third narrower, an island green on every par 3
  (water front, back and either side, its drop walked back out of any water the
  hole has), a creek across every par 4 and 5's landing zone (165-195 yds) and
  one short of a par 5's green, each with a drop; test 265 checks every pin is
  on the green and every drop dry on all four courses.
- A Global's places pay `golf_config.extreme_mult` (1.5, Admin's) times the
  Bones: `golf_set_extreme` raises its `prize_bones` as it's made Extreme (and
  back if it's put back), so the medals, the board and `pay_global_places`
  agree. Finishing a round is the Storm Chaser badge (`storm_chaser`).
- The challenge page: `ExtremeGolfStrip` over the card (the EXTREME tag, today's
  weather and wind a hole); the play screen's kicker says ⚡ EXTREME; How to play
  is `GOLF_EXTREME_HOW_TO`. Admin → Golf: `admin_golf_extreme_overview` (games,
  players, to par Extreme against Normal, water, swings by weather, Storm
  Chasers) and the multiplier (`admin_set_golf_extreme_mult`).
Golf 3D's surfaces have texture too (texKit's tinted surfaces, in yards via
`tileYd`): grass grain on the land (over its vertex colours) and a closer cut
on the fairway bands, fine turf on the tee, green and fringe, raked sand in
bunkers and waste, concrete on the cart path, leaves and bark on the trees;
meshes built by hand get flat UVs from `planarUV`, and `drape` takes a
surface.

Fetch Trail (0325, Steve, Dec 2026; mock-up
claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9; `src/fetchTrail/`) is your hound's
own 3D runner, not a challenge: always open, from the Kennel (a tile in the
games row under its scene) on a 1.3.0 build (`HAS_3D`) while Admin's "Fetch Trail is open" is on (`fetch_config.enabled`, `useFetchTrailState`; staging and production alike, Steve, Dec 2026: "use the admin switch"; off hides it and `fetch_run_start` refuses). Three lanes seen from
behind your hound in its Kennel look (`houndLookOf`; the model, `buildHound`, is slim with a chest, haunches, its head up on a neck so it shows over the back, hanging or perky ears, a curled tail, and eyes, nose and brows for the shop's preview: a tester found it "too round" with "no eyes", Dec 2026): swipe for a lane (or
tilt, `expo-sensors`; its Tilt switch shows before and after a run, hidden while running: Steve's daughter's arm kept touching it on an iPad), up or tap to jump logs (birch, pale with dark marks, moss and an outline, so they don't vanish into a brown trail behind a brown hound: Steve, Dec 2026; `logObj`; tap again in the air for a double jump, with a twirl: one a jump, up to about 1.56 m, so bushes, now 1.6 m to match how they're drawn, still need going round or Spring paws; a tap just before landing jumps on landing; Steve's daughter, Dec 2026: "you can't double jump and she crashes"), go round bushes, grab
treats (gold bones that glow and bob, half as big again, so they read at speed), a stick every 200 m. While running, the trail takes most of the screen (the camera a little higher and further back, looking further ahead), the gear you have is buttons on it, and messages fade after about 2 s; at a crash the Golden Bone card sits under the trail, so what tripped you stays in view (a tester's video, Dec 2026). A pause button (bottom left; Steve: "Can we add a pause button?") holds the world still (`TrailWorld.pause`: no time, gear, chase or input), with Resume (a 3-2-1) and End run; leaving Hound mid-run pauses it. `trailWorld.ts` is the plain three.js world
(loaded only behind `HAS_3D`, through `FetchTrail3D.tsx`'s React Three
Fiber canvas); the screen hands out gear and hears back through
`onEvent`. Today's Move points fill the gear bag (`fetch_gear`: a
Hoverboard per 2,000, a Rocket per 5,000, Spring paws per 500 strength,
a Treat magnet per 1,000 cardio, 5 of each a day; Admin sets the rates).
A crash offers a Golden Bone to keep running (`fetch_golden`: 100, 150,
250, 375, 500 Bones, 5 a run; Steve: "extending the run, not additional
gear"), with the Bones packs (`BonesPacksCard`) one tap away so no one
leaves the run; today's board shows each run's Golden Bones. The board ranks by score (0326, Steve: meters, treats and how far you lasted): the meters worth ×1 rising to ×3 at 2 km as the trail speeds up, plus 5 a treat; `fetch_score` on the server and `fetchScore` in `fetchTrail/score.ts` are the same, so change them together. Since 0327 (Steve, Dec 2026, the mock-up's Fetch Trail board) the trail winds and rolls over hills (`trailPath.ts`: `trailCx`, `trailCy`; the lanes stay straight underneath and `bend()` in trailWorld.ts draws everything through it), and every 300 m a fence crosses it with two dog doors: +150 m, a treat room (8 s of treats) or a squirrel chase (15 s; caught, 25 treats and a Treat magnet). The run's doors go to `fetch_run_finish` (`p_doors`), which allows for them in its checks and keeps them for Admin. Its pace is Admin's (Steve: "increase consistently but control it"): `fetch_config.speed_start`, `speed_per100` and `speed_max` (9, 0.5, 20 m/s), through `fetch_state`'s `speed` and `trailPace`. The lanes change along the trail (Steve: "how would 4 lanes look ... or at least different"; `laneCount` in `trailPath.ts`): mostly 3, a meadow of 4 every 460 m from 140 m (flowers, and a fence with all three dog doors), and a log bridge of 2 between them (planks, posts, a stream either side, logs only). Lanes are positions across the trail (`laneCenters`), not indices; an LED sign says what's coming, your hound moves to the nearest lane as they change, and no obstacles sit where they change. Before a run the title row holds Board (your place today; it opens the Leaderboard sheet: Today's runs, Friends (today, you and your friends) and All-time (each person's best ever, with its day), 0337 `fetch_board(day, tab)`, `BoardTabs.tsx`; Steve, Dec 2026) and Shop (the Trail shop) where the run's 0s would be, and Start run is full width (Steve, Dec 2026: "I had no clue where the trail store was or the leaderboard"). Today's runs (0328, Steve: "Where do I see the leaderboard") are a section on the screen, always there (`FetchBoard`: the top 10, and you under it with your place, `fetch_state`'s `my_place` and `runners`), and on Today's Hound card (`FetchTrailToday`: one line and one row, never bigger (Steve: it "should NOT expand much larger than this"): your place today against everyone and the leader's score, your row or before your first run the leader's, and "Run"; on 1.3.0 while Admin's switch is on, like the Kennel's row). Power-ups (0338; Steve, Dec 2026: "can we add some power-ups to the trail") are found on the trail, free, about one every 250-350 m (`addPower`: a glowing token with a beam of light): 2× Treats (8 s, every treat counts twice), Slow-mo (6 s, the trail at 60%) and Shield (10 s, one crash forgiven); `powers.ts` has their names, seconds and colours. The run's power-ups go to `fetch_run_finish` (`p_powers`, one per 200 m at most; each 2× Treats allows 100 more treats) and Admin's card counts them. Every timed gear and power-up counts down on its button, a bar draining and red for the last 2 s (Steve: "a countdown timer for the short lived bonuses/gears"; `gearTimes` / `powerTimes`, `GEAR_SECONDS`, Steve's: Rocket 7 s, Treat magnet 12 s, Spring paws 10 s or 2 big jumps (`SPRING_JUMPS`), whichever first; the Hoverboard isn't timed, it lasts until it takes a crash and its button says "on"). The Trail
shop (`TrailShopScreen`, `fetch_items` / `fetch_buy` / `fetch_equip`,
colours in `trailLooks.ts`) sells looks only: board and rocket skins,
trail themes, extras, for Bones or for treats from the Treat jar (0344,
Steve, Dec 2026: "accumulate Treats ... the highest run per day, the treats
carry over for items in the shop"; "2.5 treats per Bone and existing runs
count"): each day the most treats in one finished run banks
(`fetch_jar_banked`, worked out from the runs, so days already played
count and ten runs don't count ten times), up to
`fetch_config.treats_day_cap` a day (1,000; Admin's, days already played
too), `fetch_jar.spent` what's been
spent, an item's treats price is its Bones price × `fetch_config.treats_per_bone`
rounded up (`fetch_treat_price`, worked out on every read, so a rate saved on
Admin's Fetch Trail card is the shop's price at once; the shop rereads on focus), and
`fetch_buy(..., p_with)` takes 'bones' or 'treats'. The jar shows under
Fetch Trail's title and on the shop, which has a Bones button and a treats
button side by side. The phone sends the distance when a run ends and
`fetch_run_finish` caps it at what the time allows; while it runs it also
saves it every 10 s and at a crash (`fetch_run_checkpoint`, 0339), so a run
the app never finished counts with its last saved distance: the next
start, or 30 quiet minutes (`fetch_close_stale`, in `fetch_state`), closes
it (Steve's daughter, Dec 2026: the app closed at 18,103 and the run was
saved with 0 m). Every 3D shape in the trail world is made once and shared
(`sg()` in trailWorld.ts) and a thing's own materials are freed in
`take()`: each treat, bush and sign used to build its own, nothing freed
them, and a long run (20,000 shapes by 5.7 km) ran an iPad out of memory.
New trail objects use `this.sg(...)`, never a bare `new THREE.*Geometry`. Surfaces have texture (Steve, Dec 2026: "start with Fetch trail first
because of the complexity and because it's used the most"): texKit's tinted
surfaces (`groundTint`, `tuftTint`, `dirtTint`, `leafTint`, `barkTint`,
`waterTint`: light grey patterns the theme's colour tints, so one set serves
every trail theme) on the ground (it has UVs, in 8 m tiles), the grass edges,
the dirt path (grain, pebbles, two ruts, now and then paw prints), the
streams (flowing), the trees' bark and leaves, the bushes and palms, and the
city's buildings (texKit's `facade`, a bay of windows a side). The textures
slide with the run (`scrolls`: offset per meter) so nothing drifts under your
hound. Props' materials are made once a world and shared (`pm`, `barkOf`,
`leavesOf`): each theme change used to make new ones for every tree. Admin → Overview →
Hound → Fetch Trail (`admin_fetch_overview`: Golden Bones used, by whom,
the Bones, how much further, packs opened and bought from a run).

Ghost mode (0372; Steve, Dec 2026: "Build out ghost mode in Fetch trail with
a friend"): race a friend's run, or your own best, their hound a see-through
lilac ghost with its name over it, on the very same trail. Every run has a
seed (`fetch_runs.seed`), and the rows, fences and what's in them come from
the seed and the distance only (`src/fetchTrail/ghost.ts`: `TrailPlan` fixes
the row slots and fences along the trail, and each slot, stick, power-up and
sponsor bone draws from `rngFor(seed, slot, salt)`), never from what happened
before, so a +150 m door, a rocket or a treat room doesn't change what comes
after. Anything new on the trail that's random draws from the plan's numbers
the same way (decoration and the squirrel may use `Math.random`). While a run
goes the phone keeps a trace (`TraceRecorder`: every 0.3 s of run time, paused
and crashed time not counted: centiseconds, decimeters, lane x, treats,
flags), sent with `fetch_run_finish` (`p_seed`, `p_trace`, `p_ghost`; checked
by `fetch_trace_ok`, kept for each day's best, ghost wins (14 days) and the
best ever). A race runs on the ghost's seed; the Ghost button by Board and
Shop opens the picker (`fetch_ghosts`: who beat your ghost lately, to race
back; friends' best today and best ever; your own best), `fetch_ghost` loads
one (seed, trace, its hound's Kennel look), a banner over the trail says what
to beat, a chip while running says how far ahead or behind and its score
then, and the result says who won. Beating a friend's ghost tells them
("Sam beat your ghost on Fetch Trail", `board_push` kind 'ghost', once a day,
their Move board & Fetch Trail switch, Admin's `fetch_config.ghost_push`); the
tap opens Fetch Trail with that run ready (`FetchTrail: { ghost }`). Admin →
Overview → Hound → Fetch Trail ghosts (`admin_fetch_ghost_overview`).

Bone Pile (0390; Steve, Dec 2026: "Everyone loves Fetch Trail and I want to
make another one like it. A game similar to Mahjong (Hound themed) ... different
by having multiple special-ups based on move points ... using bones to advance";
"I want it to be 3D with texture and as we go through, show anyone that is
passed. This is a social/fitness with friends app - so each thing needs to add
community based elements throughout"; the "Bone Pile in 3D" row of
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "build it as drawn"; `src/bonePile/`)
is your hound's own tile game, like Fetch Trail: always open from the Kennel (a
tile beside Fetch Trail's) on a 1.3.0 build (`HAS_3D`) while Admin's "Bone Pile is
open" is on (`bone_config.enabled`, `useBonePileOpen`). 144 tiles in a hound
shape (`bone_layout`: the doghouse, the bone, the paw, a new one each day); tap
two free tiles that match (free: nothing on it and one side open; `isFree` in
`rules.ts`, the server's the same). The tiles are a real set (0395; Steve's
daughter, Dec 2026: nine pictures, sixteen of each, was "too easy. It's just
matching"): 34 types, four of each on the full pile (Bones, Paws and Balls 1-9,
the doghouses N E S W, the collars red, green and gold) and 8 bonus tiles, one
of a kind (four seasons, four treats, in coloured frames): any season matches
any season, any treat any treat (`matchGroup` in rules.ts, the server's
`bone_group`: change them together). Pile 1 is dealt from 9 types (Bones 1-9),
pile 2 from 18 (Bones and Paws), pile 3 and free play from all 36 groups
(`bone_config.types_1` / `_2` / `_3`, Admin's). The faces are drawn in
`bonePile/faces.ts` and painted into a 7 x 6 atlas (`ATLAS_COLS` /
`ATLAS_ROWS` in boneWorld.ts); each face is a big number or letter over a big
picture on a tint by kind (bones amber, paws lavender, balls mint), and a tile
that isn't free is drawn dark (`ivoryDim` / `faceDim`), so the free ones stand
out (Steve, Dec 2026: players found the tiles hard to see; BP3 on the design
canvas). The shapes tell the suits apart too, for colour-blind players. `bone_start` takes `p_set` (2): an app from
before 0395 is asked to update, and `bone_runs.tile_set` keeps which set a run
was dealt from. Three piles a day (0393;
Steve, Dec 2026: "3 a day, with increasing difficulty ... the same 3 a day to
standardize scoring and then randomized each day"): pile 1 Easy is 1-2 layers
(about 64-94 tiles, 3 min), pile 2 Medium 2-3 (122-136, 5 min), pile 3 Hard 4-5
(138-144, 8 min since 0397: Steve, Dec 2026, his mom and daughter couldn't
get halfway through Hard without 3-4 Golden Bones). Each is a cap plus some of the next layer (0395; Steve, Dec
2026: "Medium should be 2-3 layers, and Easy should be 1-2 layers. The
randomness is what will entice users to come back"): `'bone:1~K'` is the bone
capped at 1 with a tile on some of its higher spots, K a seed that picks which
and how many (`bone_shape_map`); pile 3 is the tall shapes on the same
footprints (`'doghouse+:4~K'`, `bone_tall_map`: up to 5 high; Steve: "I would
Hard to have 4-5 layers, not only 3"), and free play the full tall shape. The
day's seed picks each pile's shape and K (`bone_day_piles`), so the layouts are
new every day and the same for everyone; every start deals the tiles fresh
(Steve: "it reshuffles ... each time a new start occurs"), dealt by reverse
play so every deal clears, and the best try on each pile counts. A pile opens once the one before has been played; any can be
played again. Your day is your best on each pile added up (`bone_user_best`,
`bone_day_bests`, the boards; All-time is each person's best day), friends race
on the same pile (their best run on it, `levels`), and passing a friend is
passing their day (never someone on 0). Admin sets each pile's clock
(`time_1_s`, `time_2_s`, `time_s`). Free play is any shape, any time. The server deals, reshuffles (`bone_shuffle`: a Dig or a Golden
Bone) and checks every match when a pile ends (`bone_finish` replays the move
log: `[t_ms, 'm'|'f'|'u'|'h'|'z', a, b]`); the phone plays it in 3D
(`boneWorld.ts` behind `BonePile3D.tsx`'s lazy require: thick two-tone tiles
instanced, the nine faces in one atlas, felt with paw prints, texKit's wood
rails, the bowl the pairs fly to; picking by raycast, `pick()`). Score: 100 a
pair × the combo (each match within 3 s of the last, up to ×5), +10 a second left
when the pile's cleared (`scoreRun`, the server's rules). Special-ups from
today's Move points, never for sale, 5 of each a day (Admin's rates): Sniff per
1,000 (shows a pair), Dig per 2,000 (shuffles), Rewind per 500 strength (takes
back a match), Fetch per 1,000 cardio (clears a pair), Zoomies at 10,000 (+20 s).
No pair left: a free shuffle first, automatically (0397, `bone_shuffle`
'free', `bone_config.free_shuffles` a pile, 1, Admin's), so Golden Bones are
for time. Stuck or out of time: a Golden Bone (100, 150, 250, 375, 500 Bones, 5 a pile,
shuffles and +45 s since 0397, `golden_s`; each notes why it was bought, stuck or
for the time, `golden_stuck` / `golden_time`, on Admin's card; the Bones packs one tap away) or Ask your pack (friends get a
push; the first to tap gives you a Dig from their own bag, `bone_ask` /
`bone_give`, once a day each way; a friend's Dig also adds the Golden Bone's
seconds, `golden_s`, counted in `bone_limit_s` by `gift_used`, 0396; Steve,
Dec 2026: "add the +30 seconds to a friend's Dig", so asking helps when the
clock has run out too). Friends all the way through: who's on today's
pile (cleared, playing now, how far) and the score to beat; while playing their
best runs today race along the strip at the same second (their match times,
`trace`), and passing one says "You passed Sam!" with Wave (`bone_wave`, a
push); at the end who you passed (a push to each, `bone_pass`), the friend
still ahead (Race again), Dare a friend (`bone_dare`); and each club's weekly
pack pile (every pair anyone in the club matches, `bone_config.pack_goal`).
Pushes go through `board_push` (0359), kinds `bone_*`, data `{type:
'bone_pile'}` (a friend's ask opens it with the ask to give). Admin → Overview
→ Hound → Bone Pile (`admin_bone_overview`, the switch and the numbers,
`admin_set_bone_config`). How to play (`bonePile/howTo.tsx`).
One pause a pile (Steve, Dec 2026: "a pause option on bones pile, which hides
the screen so folks cannot cheat"; "Can we only allow one pause a run?"): the
pause button by the X stops the clock and covers the pile with a solid card
(`pausedAt` in BonePileScreen; resuming moves the run's start on by the pause,
so the move log's times are play time, which `bone_check_times` allows).
Leaving Hound mid-pile uses that pause; once it's used, leaving still covers
the pile but the clock keeps running (`covered`). App only, no server change.
No screenshots or screen recordings of a pile from 1.4.0
(`expo-screen-capture`'s `preventScreenCaptureAsync('bone-pile')` while a pile
is on screen, behind `HAS_SCREEN_GUARD`, a lazy require): iPhone from iOS 13,
Android's secure flag.

## The Kennel's page

Your hound first (Steve, Dec 2026: "the games pushes the view down"; Ken1-3 on
the design canvas): the header (back, the hound's name and rank, Bones, the
house; your own avatar is in the hound's sheet and Hound → Your look, not the
header), then the scene, then the games as one row of tiles under it (Fetch
Trail, Bone Pile, Pup Up where each is open: an icon and a name, a gold +25
while its daily play Bones wait), then the sticky tabs. On the scene the place
switch (Yard, Park, Porch, Room) is a small pill top left, in the sky, the mood
chip bottom left and Fed / Feed a small chip bottom right, so none sit on the
sun, the hound or the props along the bottom. A new hound game joins the games
row.

The Today tab under the tabs (Steve, Jan 2027, the page cleanup: "Build it as
drawn"; /mnt/project-files/page-cleanup/kennel-before-after.png): one Care card
first (`care/CareCard.tsx`: Bath, Treats and Kitchen, a picture each with how it
is and its one button, ringed in orange while the hound needs it now; Treats and
Kitchen open a sheet holding CareTab's pantry and kitchen cards as they were;
below the kitchen's level only Bath shows, since locked things in the Kennel are
hidden), then Today's walks with the finds as its last row (Book › opens the
collection book), then the diary under More.

The hound's mood (`kennel_view`): Happy with today's goals done or 4+ points
(a point a goal day this week, 2 for a treat or meal today), Okay at 2-3, and
since 0533 Okay too after a Kennel walk or a workout of 10+ minutes today
(`kennel_moved_today`; Steve, Dec 2026: a friend worked out and his hound slept
all day), else Sleepy. Sleepy naps in its bed through the day, and a tap or the
toy wakes it for 10 minutes (`WAKE_MS` in YardArt.tsx); at night (8 PM to 6 AM)
it stays asleep.

## Hound Legends from the yard and the Kennel

Opening the game from Hound (0511; Steve, Dec 2026: "an icon on the Today screen
(yard view) to open up Hound Legends. As well as a place from the Kennel"; "Today
should stay uncluttered and only show Legends for those who have it"; he picked a
signpost in the yard and a tile in the Kennel from renders). Who has it is
`my_hound_game()` (the caller's `game.players` row: played, `last_at`, the phone
kind from 0508's version); `useHoundLegends` (`src/legends/`) shows the yard's
signpost only to someone who played in the last 30 days on this kind of phone
(iPhone and iPad are one kind), and a tap that finds no game hides it on this
phone until the game says hello again (`hound.legends.missing`). A phone can't
ask whether an app is installed without a native build (LSApplicationQueriesSchemes,
Android's `<queries>`), so the tap is the test; every open goes through PR 1169's
`openLegends` (houndgame://open, then the download link, then /legends).
- The yard: a mossy signpost by the back fence at the top of the driveway, past
  the garden bed (`LEGENDS_AT` in yardWorld.ts; the left lawn is the pair
  streak's friend's), LEGENDS pointing left, out of the yard (Steve), no label,
  a soft glow, a warm pool at night; in 2D between the board and the hoop
  (`AT.legends`). Key 'legends', a tap counts as `tap_legends`.
- The Kennel: a Legends tile at the end of the games row for everyone on a 1.3.0
  build, moss green, NEW until first tapped on this phone; it opens the game for
  players, else `LegendsSheet` (Moss's picture from the website, See the story,
  "I have it: open it"). No store links while the game is in testing.
- `note_legends(place, what)` counts it (yard, kennel, sheet; seen once a day,
  taps, where they went, missing); Admin → Hound Game → Opening Legends from
  Hound (`LegendsOpensSection`, `admin_hg_legends_opens_overview`).

## Pup Up

Pup Up (0449; Steve's youngest daughter, Dec 2026: "a 2048-style game inside of
Hound and keep the theme"; the Pup Up row PU1-PU5 of the design canvas; Steve:
"Build all your recommendations. One exception is I want to add pup up Directly
to people to test it before enabling it for everyone"; `src/pupUp/`) is your
hound's own merge game, like Bone Pile: never "2048" or its look. A 4x4 yard;
swipe and every toy slides, two the same merge one rung up the ladder (Kibble,
Treat, Biscuit, Bone, Ball, Frisbee, Squeaky, Leash, Collar, Doghouse, Golden
Bone, Moon Hound; `LADDER` in `rules.ts`), 2^level points a merge. A squirrel
drops in now and then and is a wall until a merge beside it chases it off
(`chase_pts`) or it leaves after `squirrel_stay` swipes. The rules are
`pupUp/rules.ts` and the server's `pup_slide` / `pup_replay` (the drop's LCG,
the squirrel, the bag): change them together; test 308 replays fixtures made
from rules.ts. Each day's yard is seeded the same for everyone
(`pup_day_seed(day, try)`); one counted try free, +1 per 2,000 Move points up to
3 (`pup_tries`); free play any time, never counted. The bag (Rewind per 500
strength, Fetch a tile per 1,000 cardio, Swap per 2,000; 5 of each a day; never
sold) is checked when the run's move log is replayed (`pup_finish`, `pup_save`
every 15 moves; a run left open closes the next day or after 12 quiet hours).
The day's first Golden Bone in a counted try pays `golden_bones` (100), and the
day's first try pays daily play Bones (0414's system, game 'pup'). Friends:
today's board, who you passed (`pup_pass` push), Wave, Dare (`board_push` kinds
`pup_*`, data type 'pup_up'). Who sees it: a 1.3.0 build (`HAS_3D`), and either
`pup_config.enabled` (off to start) or the person on `pup_testers` (admins
always); the server's `pup_state.can_play` decides (`usePupUpOpen`). Ways in:
the Kennel's games row, the Hound tab, a fourth tile in Today's "Your hound" row, and
a toy box at the front of the yard (3D and 2D, no label, a glow while its daily
Bones wait; key 'toys'). Admin → Overview → Hound → Pup Up (`PupUpAdminCard`,
`admin_pup_overview`, `admin_set_pup_tester`, `admin_set_pup_config`): testers
(search, Add, Remove), Open to everyone, the numbers and the counts. How to play
is `pupUp/howTo.tsx`. No Global yet (PU5 is later).

## The Daily Sniff

The Daily Sniff (0455; Steve, Dec 2026: "Mock trivia as something that be a
daily game, but create it in a way that move to sponsor or global challenge in
the future"; "we will need to not replicate questions too frequently ... a
question store ... populated with AI calls on a schedule"; "a prompt on the
Yard ... once the turn is done, it goes away"; "I want to build it now and have
all users see it today"; Tq1-Tq11 on the design canvas; `src/dailySniff/`) is a
daily 10-question quiz, the same paper for everyone, on every phone and the web
(no 3D). One counted go a day (answers are known after, so no Move-point
retries). The server times every question (`sniff_question` starts the clock,
`sniff_secs`, 20 s down to 8 s, `grace_ms` for the trip) and scores each answer
(`sniff_answer`: `base_pts` + up to `speed_pts` for what's left, the 10th
×`last_mult`); the phone only shows. Move points give Sniff (a 50/50, per
`sniff_per` cardio) and Paws (+`paws_s` s, per `paws_per` strength), `max_each`
a day, and the Bonus 5 at `bonus_at` (five more, added to the day's score).
25 daily play Bones (0414's system, game 'sniff') and `perfect_bones` for all
10. Boards Today / Friends / This week / All time (`sniff_board`; each row, and
Friends today, says its Bonus 5, 0463's `bonus` from `sniff_bonus_json`: "1,410 ·
6/10 · 🦴 2/5", Steve: "I'm supposed to see ... bonus questions for others"), who you
passed (`sniff_pass` push), Wave and Dare (`sniff_nudge`), what friends picked
after you've answered, a streak, and the morning push only for people who've
read `morning_after` (10) papers (`sniff_morning_due`; Steve: "it builds the
habit"). All `sniff_config`, Admin's; `enabled` is on.

- Where it shows: a rolled newspaper on the yard's front lawn by the heart
  (`PAPER_AT`, 2D `AT.paper`, key 'paper'), its label always on while unread,
  outside the 4-label cap, and "Read it" as the action under the yard (a friend
  or pair request still wins) for the day's first two loads of Today
  (`dailySniff/sniffLead.ts`, `SNIFF_LEAD_LOADS`, kept on the phone; Steve, Dec
  2026: "only the first or second time Today loads up, after that it should be
  whatever is pressing"), then after turns, training, a pair's turn and a
  hungry hound; first in Classic's Your games row (`paper` on
  YourGamesCard, an orange dot); the Hound tab's Kennel chips; and a row at
  the top of Games → Playing, always there, read or not (your place today,
  a tap opens the results and Leaderboard; Steve, Dec 2026: "Where do I find
  the daily sniff - leaderboard"). Read, it's gone
  till tomorrow (`useDailySniff`'s `unread`, `sniffChanged`); never a pile of
  old papers, except that once the Bonus 5 opens (Move points) the paper comes
  back for it until it's played (`useDailySniff`'s `bonus`: "Bonus 5 open" on
  the yard's chip, "Your Bonus 5 is open" as the action, which never leads like
  the unread paper; "Bonus 5" in Classic's Your games; the Playing row's dot; no
  push; Steve, Dec 2026). Push data type 'daily_sniff' opens it.
- The store (`sniff_questions`): five categories (dogs, fitness, food, world,
  hound; `mix` a paper), a level, a fact and a source each; facts, never health
  advice. A question isn't asked again for `reuse_days` (365) and never twice to
  one person; past that the least recently used come back. Near-duplicates are
  refused (`sniff_norm` unique, trigram similarity). The paper is made ahead
  each night (`sniff_make_ahead`, pg_cron `hound-sniff-sets`). Sunday the
  `sniff-topup` Edge Function asks Claude (`model`, Haiku to start; deploy with
  `supabase functions deploy sniff-topup`, `ANTHROPIC_API_KEY`) for `topup_n`
  drafts, which wait for Admin unless `auto_approve`; Claude never writes Hound
  questions (Admin types those in). A reported question voided re-scores
  everyone who answered it.
- Later: a set belongs to a day or a challenge (`sniff_sets.kind`,
  `challenge_id`), so a Global week, a club game or a sponsor's question plugs in.
- Admin → Publish → Quiz (`DailySniffAdminCard part="publish"`: the switches,
  the model, the store, drafts, reported, the next papers with Swap, Add a Hound
  question, the numbers) and Overview → Hound → The Daily Sniff
  (`admin_sniff_overview`). How to play is `dailySniff/howTo.tsx`.

## The hound game

A separate app (`sigmasteve/hound-game`; Steve, Dec 2026) that signs in with the
same Hound account; its own project never changes this repo, so its server side
is built here (0486). Its tables are in the `game` schema, which the API doesn't
serve; the game calls `hg_hello` (after sign-in: whether the account was made in
the game, the hound's name and whether to ask for one, set with
`hound_intro_name`), `hg_levels` (each level with the seed everyone is dealt
today), `hg_submit_score` (refused past the level's highest score, fewest
seconds or moves, or on another deal; a run id sent twice counts once; 200 a
day), `hg_board` (Top or Friends, a day or all time, `board_name`'s names, test
accounts out) and `hg_friends`. For the rest it reads what Hound has:
`my_kennel`, `my_yard` (`spots.house`), `friend_kennel`, `my_move_history`.
Changing any of those changes the game too. Someone can sign up in the game
without Hound (Steve): `game.players.made_here`, and with no
`profiles.last_active_at` `email_plan` sends them no daily emails. It pays no
Bones and doesn't count for the Hound streak yet. Admin → Overview → Hound Game, its
own subtab with the card open (Steve, Dec 2026: "its own pill/tab, not mixed in
with the other games"; `admin_hg_overview`). The card has pills (Steve, Dec 2026:
"Create pills, since it's getting larger and I don't want to scroll all the
way"; `HOUND_GAME_PILLS` in HoundGameAdminCard, kept on the phone): Players (who
plays, Versions, What gets played, Saved games, Opening Legends), Puzzles,
Valley (Valley level, Bigger Valley XP, Neighbors, World boss), Rewards (Paw
Coins, Trading post, Battle gear) and Social (Game invites, Game notifications,
Walking together); a new section goes in the pill it belongs to, and each pill
is a place in Admin's search (`SEARCH_PLACES`' `hgame`). A new level is added
under Puzzles, which is what Admin calls levels (Steve: "name it Puzzles"; the
database and the game keep "level"), `admin_hg_set_level`, no migration).


Inviting friends into the game (0524; Steve, Dec 2026: "Yes, build it now",
the game's invites and lanterns): `hg_invite_code()` (10 characters, a-z and
2-9, one a person, separate from Hound's friend code), `hg_invite_who(code)`
({name} by board_name, signed out too, for houndchallenge.net/play/<code>:
`site/play.js`, the App Store button and Open the game, houndgame://play/<code>;
no Google Play button until the game is approved there) and
`hg_invite_use(code)` ({ok, why: not_found / self / already / limit, name}): a
normal pending friend request the inviter answers; with the default friend's
automatic friendship the friendship stays and an ask waits beside it
(`game.invite_asks`, listed by `hg_friend_requests`, answered by
`hg_answer_friend`: yes makes it real, no keeps it automatic). Who brought whom
(`game.invites`, one row an invitee) only for someone new to Legends (first
opened it in the last 7 days or not yet, no bridge won before), never a test
account; complete once they're friends and the invitee has won 'bridge'
(triggers on friendships and game.scores). `hg_friends` rows add `fitness`
(opened Hound: Fitness) and `invited`; `plays` was already there. Signed-out
misses are capped for everyone (600 in 10 minutes). Admin → Hound Game →
Social → Inviting friends (`admin_hg_invites_overview`, `admin_hg_set_invites`,
on to start).

Usernames (0520; Steve, Dec 2026: an Apple sign-up in the game showed as
"58v9cr4fn2", the start of its relay email): a new account with no name is
"Hound user" (`handle_new_user`), never a piece of its email. `hg_hello` also
answers `username` and `ask_username` (no username, and made in the game or
`profile_name_is_default`: blank, "Hound user" or the start of their own
email), and `hg_set_username(p_username)` sets it with Hound's rules, refusals
as `{ ok: false, why: 'format' | 'not_allowed' | 'taken' }`, turning
use_username on and, only while the name is a default, making it the name;
the sign-in metadata is left alone, so Hound's welcome still asks for a real
name. Older accounts keep their email-start names until Steve decides.

Free play (0487; Steve, Dec 2026: "I like the Free play"): today's puzzle is one
deal for everyone, and every reshuffled round goes to its own board instead
(`hg_submit_free`, `hg_submit_score`'s parameters with any deal;
`game.scores.free`), each person's best ever (`hg_board`'s period 'free', Top or
Friends; `hg_levels`' `best_free`). 'day' and 'all' stay today's puzzle only.

Paw Coins (0488; Steve, Dec 2026: game time "actually Paw Coins should be
rewarded ... Not things that actual money purchasing bones can buy", then "Yes,
Free play included"): off until Admin → Overview → Hound Game → Paw Coins turns it on
(`game.coin_config`, `admin_hg_set_coins`, `admin_hg_coins_overview`). A won
run pays into the Prize Counter's wallet (0243, `paw_wallet_log.source`
'hound_game'): `daily_pts` (15) for the first win of each level's deal a day,
`free_pts` (5) a Free play win, `find_pts` (5) a find (`hg_find(find, day)`,
each id once a day, `finds_day` 3, only on a day with a saved run), all under
`day_cap` (60) a person's day and twice it in any 24 hours (`hg_coin_room`,
since `hg_day` takes yesterday and tomorrow), plus `first_pts` (50) once a level
for its first win ever, outside the 60. A lost round pays nothing; a run id pays
once (`game.coins`, `hg_pay_run`), and a retry answers what it paid.
`hg_submit_score` / `hg_submit_free` answer `coins` {on, paid, first, today,
limit, balance}; `hg_wallet(day)` the balance, today, the limit, finds left and
today's payments. Coins buy only coin-only Prize Counter items, never anything
the Bones shop sells.

The trading post (0495; Steve, Dec 2026, in the game's project: a shop and a
trade-in, and 100 Paw Coins a day in total): `coin_config.day_cap` is 100 (it
was 60; 200 in any 24 hours). Off until Admin → Hound Game → Trading post
(`game.shop_config.enabled`, and the game's Paw Coins on too). The shop is the
game's own looks (`game.shop_items`: id, price, on/off, order; never
kennel_items, never Bones; `game.shop_owned`, an item switched off stays owned):
`hg_shop(day)`, `hg_shop_buy(item, price, day)` (the price the player saw; owned
already takes nothing). The trade-in is a basket of `trade_finds` (10) sticks,
stones and shells for `trade_pts` (5), `trades_day` (5) a day, only on a day with
a finished round, inside the day's limit, each basket id once
(`hg_trade(trade, gave, day)`, `game.coins` kind 'trade', what was given in
`game.trades`); the bag is on the phone, so the limits are what hold it.
`admin_hg_shop_overview`, `admin_hg_set_shop`, `admin_hg_set_shop_item`.

Saved games (0497; the game's project, Dec 2026, Steve there: "We absolutely
have to save progress, especially if it's a small footprint"): one save an
account (`game.saves`: the game's own JSON, never read by Hound, its `rev`, and
`prev`, the copy before, for a repair by hand). `hg_save_get()` is { rev, data,
updated_at } or null; `hg_save_put(rev, data)` stores it only when rev is the
stored one (0 with none) and answers { saved, rev, ... }, a refusal with `why`
('conflict' with the stored copy, 'too_big' over 64 KB, 'limit' past 600 a UTC
day) as an answer, not an error, so `game.save_days` can count it. Admin →
Hound Game → Saved games (`admin_hg_saves_overview`, read only).

Deeper rooms (0502; the game's project, Dec 2026, Steve: "yes" to rooms 2 and 3
below Old Bristle earning battle points in the same 60 a day): a battle puzzle's
round is its first room, and a win in room 2 or 3 below it is
`hg_deeper(level, run, room, day)`, kind 'battle' with ref
`deep:<level>:<room>:<run>`, paid by `hg_valley_award` like a won round (the same
cap, the same Hound XP), no score, board or Paw Coins. It needs a won round of
that puzzle that day (Free play too), one room 2 and one room 3 a won round;
otherwise "Send the won round first." keeps nothing, so the game sends it again
once the round is in. hg_valley's battle block has `deeper: true`.

Battle gear in Hound (0500; Steve, Dec 2026, in the game's project: "if we
equip gear, I want the gear to show up in Hound: fitness", then "Wear it in
both"): each piece of the game's gear is a Kennel item never sold (cost 0,
available_until 2000-01-01, season "Hound Legends" in `kennelItems.ts`, so it
shows only to its owner): `game_helmet` (head, kind `miner`), `game_boots` (feet,
`gripboots`), `game_bell` (neck, `bell`), drawn in HoundArt and
`yard3d/houndDress.ts` (the 3D shapes are the game's own, keep them the same).
The game calls `hg_gear(gear, day)` (made: in kennel_purchases at 0 Bones, once),
`hg_wear(gear, day)` (one piece at a time; puts it in its slot and keeps what was
there in `game.gear_worn.was`; null takes it off and puts that back, only if the
gear is still in the slot) and `hg_gear_state(day)`, each answering { on, owned,
worn, kennel } (kennel is my_kennel's row). Off until Admin → Hound Game → Battle
gear in Hound (`game.gear_config`, `admin_hg_set_gear`, `admin_hg_gear_overview`);
off, nothing is added or put on, but gear still comes off. A new piece is a
`game_...` row in kennel_items and kennelItems.ts with its drawings, shipped by
update before the migration that adds it.

Neighbors and errands (0501; the game's project, Dec 2026, Steve there: "As the
admin, I would be able to configure when something is available"; "Start with
two"): `game.neighbors` (tansy, badger, a switch each) and `game.errands` (kind
clue, go, play or bring; its words; what opens it, a puzzle won or an errand
finished; weekly; the reward in sticks, stones, shells and scents, at most 10 and
2, given on the phone, never Paw Coins or Bones; off / draft / on; first and last
day; test accounts or everyone), the game's six to start. `hg_errands(day)` is
what's open to the caller (drafts and test-only ones for test accounts and
admins), `hg_errand_step(run, errand, 'asked' | 'done', day)` keeps
`game.errand_asks` (one at a time a neighbor, one new a day in the valley, a run
counts once) and finishing pays `valley_config.errand_pts` (5) Valley points,
kind 'errand', outside the 40. Admin → Hound Game → Neighbors
(`HoundGameNeighborsSection`, `admin_hg_errands_overview`, `admin_hg_set_neighbor`,
`admin_hg_save_errand`, `admin_hg_set_errand_status`). The game leaves out an
errand whose neighbor, kind or target it doesn't know, so change them together.

World boss (0503; the game's project, Dec 2026, Steve there: "Yes, the small
version", then "This is the first world boss and should be repeatable", and "I can
start from Admin"): each row of `game.boss_events` is one visit, made from Admin →
Hound Game → World boss's New visit (`admin_hg_new_boss_visit`: a boss from
`hg_boss_kinds()`, only 'thunder' so far; the id `<boss>-<start yyyymmdd>` in New
York, -2 if taken, never reused, since the game rewards once an id), off and
testers only, with its own count. Old Thunder at New Year's is the first
(`thunder-20261231`). Two visits switched on can't overlap; one starting within 14
days of another's end gets a warning; End now; past visits are kept and listed.
Every ring by anyone comes off one bar: `hg_boss(day)` (the visit on now, else one
that ended in the last 14 days) and `hg_boss_rings(event, run, rings, seconds,
day)` (a run counts once; `per_day` by `hg_day`, twice it in 24 hours; at most
`floor(seconds / seconds_per_ring) + 2` rings; past the day, beaten, or more than
10 minutes after the end, counted 0 and not an error). Strength is
`greatest(floor, per_player * players)`; `beaten_at` is set under the visit row's
lock. While testers only is on, admins and test accounts play before the start and
every batch is marked `test`; turning it off before the end deletes only those, so
real rings survive a re-toggle and an ended visit keeps all of its. The reward is
the game's own: Hound pays nothing (`HoundGameBossSection`,
`admin_hg_boss_overview`, `admin_hg_set_boss`).

Versions (0508; the game's project, Dec 2026, Steve there: "Version list and a
message", no lock; hound-game PR 95): the game sends hg_hello's `p_version` as
"1.0.0 android 2026-12-26T21:04Z" (version, ios / ipad / android, when its code
was published), kept in `game.players.version`; anything else (the old fixed
"0.1.0") is Not known yet (`hg_version_parts`, which sorts versions as numbers).
`game.version_config` (the game's own, never app_version_gate) is the version
that's out and an iPhone and an Android link (https:// or itms-beta://), and
hg_hello answers `newest` { version, ios, android } (null while the version is
blank); the phone compares versions itself and shows nothing without a link for
its kind. Admin → Hound Game → Versions (`HoundGameVersionsSection`,
`admin_hg_versions_overview`, `admin_hg_set_versions`): everyone by version,
oldest first, each opening their Admin page, then Not known yet, then the
setting with how many would see the message.

Calling a friend into the game (0510; the game's project, Dec 2026; Steve, on
GC1-GC4: "I'm good with this as a start"): the game calls `hg_call(friend,
game, day)` (game 'flag', 'crates' or 'play'; never words) and Hound sends the
push, send-social-push's 'game_call' kind: "Hound Legends / Steve wants to play
capture the flag" (the name is `board_name`). Who can be called
(`hg_call_can`): an accepted, not automatic, unblocked friend who has opened the
game, with a phone in `device_push_tokens`, "Nudges, reactions & trash talk" on
and "Game invites from friends" on (`profiles.alert_game_call_push_enabled`,
Settings → Notifications, the same switch as the game's `hg_set_calls`); a test
account and a real one never call each other. Limits are `game.call_config`
(Admin → Hound Game → Game invites, `HoundGameCallsSection`,
`admin_hg_calls_overview`, `admin_hg_set_calls`; off to start, admins and test
accounts can call each other while it's off): the same friend every 2 hours, 5
sent and 3 received a day, received 9 AM to 8 PM by the friend's clock;
`hg_call` answers why ('off', 'cant', 'friend_wait', 'sent_limit',
'their_limit', 'quiet') with `next_at`, and `hg_callable(day)` lists who can be
called and when. A tap opens the game (`legends/openLegends.ts`: `openLegends`
tries houndgame:// or, from Hound Staging, houndgame-staging://, then
`legends_links()`'s download link for the phone, then
houndchallenge.net/legends; Linking.openURL fails cleanly when nothing handles
the scheme, so no native change; never canOpenURL, which would need the scheme
in a build) on `call/<game>?from=<id>` (the game's paths; "auth/" is its
sign-in), and `note_game_call_tap` tells Admin where it went. Anything else in
Hound that opens the game uses `openLegends`.

The game's own notifications (0513; the game's project, Dec 2026, Steve there
picked "Calls, gifts and Old Thunder" for the game's 1.2.0): the game registers
its phones in `game.push_tokens` (`hg_push_on(token, platform, app)`,
`hg_push_off`), never `device_push_tokens`, which every Hound push reads.
`hg_call` sends to the game instead of Hound when the friend has a game token
(`game.calls.via`; then only "Game invites from friends" decides), else as
before. Two more, game phones only, each with an Admin switch on to start
(`game.push_config`): `game_gift` ("Sky left something at your doghouse", a
trigger on `game.left_at_home`; one a day, 9 AM to 8 PM, never while playing)
and `game_boss` ("Old Thunder is in the valley", once a visit, testers only
while the visit is). pg_cron `hound-game-pushes` (`hg_push_tick`) sends what
waited. A person's switches: `hg_push_state` / `hg_push_set` (calls is
the same switch as `hg_set_calls`; `on` false hides it all in the game); a call
sounds `howl.wav` on the game's `calls` channel, the rest `default` on `valley`;
taps `hg_push_tap`. The `send-game-push`
Edge Function sends grouped by app (the game is its own Expo project) and drops
DeviceNotRegistered tokens. Admin → Hound Game → Game notifications
(`HoundGamePushesSection`, `admin_hg_push_overview`, `admin_hg_set_push`).

## Starting games opens by level

Starting a game opens by Hound level, not Bones (0421; Steve, Dec 2026:
"instead of gating them by bones, can we gate by Levels within Hound? ...
everyone can still join a global challenge or a friends challenge or a club
challenge. They just cannot start them"; the Lv1-Lv5 row of
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Each game's level is
`game_levels` (Admin's): 0 Most steps, Streak, Distance, Tic-Tac-Go; 2
Journey, Checklist, Chess; 4 the sports games; 5 board & casino and team
games (Tracker); 7 75 Day, the Title Bout, Daily Doors. `challenge_unlock_guard`
checks it as a game is made as the caller: friends' games, community
challenges and a club's Start a game alike; Globals, server jobs, admins and
test accounts never, and joining never. Bones unlocks already earned are
kept (`game_unlocks_kept`). Admin's switch (`game_level_config.enabled`) puts
the old Bones gates back. The app reads `my_game_levels` (`challenges/gameLevels.ts`,
`useGameLevels`, `lockOf`): Create and Discover's Start your own hide what
you can't start yet, with the next level's games in a card under the list
(`NextGamesCard`: How to level up, See what's coming); a club's games show
"Start · Lv 4"; a locked tap opens `LockedGameSheet`; the level-up card says
what you can start now with Start one; the ladder lists each level's games.
A level that opens games is noted (`game_level_reached`, a trigger on
`profiles.xp_total`) and pushed (`board_push` 'level_games', pg_cron
`hound-game-levels-push`; a tap opens New challenge). Admin → Overview → Games
→ Game levels (`admin_game_levels_overview`, `admin_set_game_level`, Set all by
kind). A new game gets a row in `game_levels` (and `DEFAULT_GAME_LEVELS`).
Tests run with levels off (`_helpers.sql`); 282 turns them on.

## Meeting your hound after sign-up

The welcome wizard no longer names the hound (0483; Steve, Dec 2026, for the
Jan 1 launch: "This app is called Hound because of the necessity to have a pet
that you can name"; "I like the On7 and how is asks for the hound's name on the
first Today", "and On8 as well"; On7-On8 on the design canvas;
`kennel/houndIntro.ts`). For accounts made since 0483 ran
(`hound_intro_config.start_after`, `enabled`): the wizard skips Meet your hound
(`introAfterSignUp`; a server without 0483 keeps the page) and makes the hound
the avatar quietly; the first Today asks its name (`NameHoundCard` under Your
day in Classic, the yard's action "Name your hound" opening `NameHoundSheet`;
Keep Scout keeps it; `hound_intro_name`; a hound already called something other than Scout, named in the Kennel, isn't asked, and Today marks it named, and the wizard's Meet your hound page, when it still shows, names it through `hound_intro_name` too); for its first `days` (7) the hound is
hungry until its first meal (Today and the Kennel show `mood` 'hungry', the
yard's action "Feed <name>" goes straight to the Kennel), which is free there
(`hound_intro_feed`, give_treat without the Bones), and then that visit opens
"Fed! Now make <name> yours" (`MakeHoundYours`, the wizard's HoundStep without
the name; Done or Later, `hound_intro_met`). Admin → Overview → Hound → Meeting
your hound (`admin_hound_intro_overview`, `admin_set_hound_intro`; taps through
`note_hound_intro`).

## Daily play Bones

25 Bones a day for playing Fetch Trail and Bone Pile (0414; Steve, Dec 2026:
"add daily bones for playing fetch trail and bones pile. 25 bones the first
time open each day"): the first run or pile someone starts each day pays, once
a game a day (any Bone Pile pile, free play too). A trigger on each game's runs
(`fetch_runs`, `bone_runs`) pays it (`daily_play_pay`, `daily_play_bones`), so
any app that starts a run collects; a second payout of a game needs 18 hours
since the last, so moving the phone's date can't collect early. The app only
shows it (`home/dailyPlayBones.ts`, `my_daily_play_bones`): a gold "+25 Bones"
on the Fetch Trail and Bone Pile tiles on Today until collected, "Tap Start ·
today's first run pays 25 Bones" and a line on Bone Pile's Play button, and a
note as it lands. Admin → Overview → Hound → Daily play Bones (the switch and
each game's amount, `admin_set_daily_play`; who collects,
`admin_daily_play_overview`). A test that counts Bones from these games turns it
off first (`daily_play_config.enabled`).

## Sponsor campaigns

One system for any game's sponsors (0363, Steve, Dec 2026: Fetch Trail
sponsorships "time-limited, set in the admin console, allows for engagement
numbers, as well as time seen, along with links placed in a place that
doesn't disrupt. Also clicking a link can add a golden bone"; "build the
shared sponsor system with Fetch Trail first"; mock-ups Spons1-5 on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Separate from a Global
challenge's own sponsor (0111/0203).
- Sponsors are entered once (0367, Steve, Dec 2026: "a single shared
  Sponsor's card. Then for each type of challenge, we can select the
  sponsor and add the additional, challenge-specific entries"): `sponsors`
  holds the name, logo, colour, link and label, message and sign; each
  game's campaign (`sponsor_campaigns.sponsor_id`) keeps only the game's
  own: dates, where it shows and its extras. The sponsor's details are
  copied onto its campaigns as one is saved and whenever the sponsor changes
  (`sponsor_sync`), so the games' reads are unchanged. Admin → Publish →
  Sponsors (`SponsorsCard` editable: New sponsor, Edit, "Put on:" a game,
  each campaign's Edit / Pause / End, Archive, Report). A new
  game that takes sponsors is a new surface: its placements in
  `SURFACE_PLACEMENTS`, its extras in the campaign editor.
- A Global challenge's own sponsor (0111/0203) is picked from the same list
  (0368, Steve, Dec 2026: "let Globals pick from the same sponsors"):
  `challenges.sponsor_id`, with the sponsor's name, message, link, logo and
  colour copied onto the challenge's sponsor columns as it's picked and by
  `sponsor_sync` whenever the sponsor changes, so every read of a Global's
  sponsor is as it was. The Global keeps only its own: where they show, the
  sponsored hole, the finish message (its "Prizes from" is gone: Steve, Dec
  2026, the sponsor shows once, as "Presented by"; old rows still read). `SponsorEditor`
  (Create, and the Global list's sponsor button on Admin) shows the sponsors
  as chips (None, each one, + New sponsor; `listSponsors`,
  `admin_sponsor_list`); a new one typed in joins the list. A name typed by
  an older Admin links the sponsor of that name or makes one
  (`challenge_sponsor_link`). A sponsor needn't have a link for a Global,
  but needs one to go on a game. The Sponsors card lists each sponsor's
  Globals too (`admin_sponsor_globals`).
- `sponsor_campaigns`: a sponsor on a surface (`fetch_trail`; Hound
  Range's `range`, 0365; the 3-Point Contest's `threept`, 0382; Hound Dunk's `dunk`, 0384; Punt, Pass & Kick's `football`, 0482): its sponsor (`sponsor_id`, with the sponsor's
  name, logo (the `sponsor-logos` bucket), colour, link and label, message
  and sign copied on), start and end, the placements Admin ticked, free
  continues a day and treats for a look. One
  live a surface at a time (the latest to start); Pause / Resume / End now.
  `sponsor_live(surface)` hands the app the live one. The campaign editor
  (Put on: a game, and each campaign's Edit) has "What they're paying" too
  (Steve, Dec 2026: "add the price box to the game sponsor editor too"):
  dollars and Agreed / Invoiced / Paid, saved as that campaign's
  `sponsor_deals` price right after the campaign (cleared takes it off),
  and filled in from `admin_sponsor_value` when editing.
- Counts only (`sponsor_stats`: views, seconds on screen, taps, per
  campaign, person, day and placement; `note_sponsor` in batches,
  `countSponsor` / `flushSponsorCounts` in `sponsors/sponsorApi.ts`);
  nothing about a person goes to the sponsor, test accounts left out.
- Fetch Trail's placements: "Presented by" under the title (the only link
  before a run), an arch over the start and LED billboards every 500 m
  (`addSponsorArch` / `addSponsorBillboard` in trailWorld.ts, the sign in
  `ledText`), sponsor bones about every 350 m (+5 treats), all counted as
  seen while within 45 m ahead (`sponsorSeen`); nothing to tap while
  running. The crash card's "Visit & keep going" opens their page in the
  in-app browser and, back from it, a free Golden Bone
  (`sponsor_visit_continue`: once a run, Admin's number a day, one of the
  run's Golden Bones). The after-run strip: their message and link, and
  treats into the Treat jar for a look once a day (`sponsor_look_reward`;
  `fetch_jar.gift`).
- Hound Range's placements (0365): "Presented by" (chip), a named target
  that scores ×2 (`sponsor_campaigns.range_target`, `range_config.sponsor_mult`),
  the golden ball in their colour, the bay screen between balls (never
  mid-swing), the back-wall boards (in 3D also a hot air balloon in their
  colour drifting over the far half of the range, their name on a banner
  under the basket, `makeBalloon` in rangeWorld.ts; Steve, Dec 2026: "the
  2D version does a good job at displaying the sponsor names. The 3D
  version isn't really clear"; their target's flag reads "150 X2", the
  name being on the balloon), "Prizes from" with the prize note
  (`prize_note`) and their message and link after your last ball. Target
  hits and golden balls are counted from `range_balls.sponsor_id`.
  A visit gives a ball (0369, Steve, Dec 2026: "by clicking it - shouldn't
  something happen within the game or give a bonus"): tap the sponsor
  between balls (the bay screen, "See the offer: +1 ball") or once you're
  out of balls ("One more ball"), and back from their page you get
  `range_config.sponsor_balls` more today, once a day (`range_sponsor_visit`,
  `sponsor_rewards` kind 'ball' with its challenge; `range_allow` adds them;
  `range_sponsor_offer` says whether it's still there). Admin sets the number
  on the Hound Range card (0 is off); the report counts bonus balls and
  visitors.
- The 3-Point Contest's placements (0382): "Presented by" (chip, on the
  screen and the challenge's card), their name painted at centre court
  (`court`) and a banner hung from the rafters over the far baseline
  (`rafters`; both drawn by threeptWorld.ts in the smooth font), the money
  balls in their colour (`money`), and a visit to their page gives today's
  deep ball (`deep`: "<their label>: a deep ball worth 3", before or after a
  round; `threept_sponsor_visit`, once a challenge a day, Admin's
  `threept_config.sponsor_deep`, 0 is off): the round's last shot, from the
  deep spot after the last rack, worth `deep_pts`. Their message and link
  after a round (`finish`). The report counts deep balls earned, shot and
  made.
- Hound Dunk's placements (0384): "Presented by" (chip), their name at
  centre court (`court`), banners from the rafters (`rafters`), their car
  parked under the rim (`car`: a visit to their page from the game unlocks it
  for the day, once a challenge a day, `sponsor_rewards` kind 'car'; jump it
  and make the dunk for `dunk_config.car_pts`, 0 is off; with no sponsor the
  world draws a red HOUND car) and their message and link after a round
  (`finish`). The report counts car visits, jumps and dunks made over it.
- A Global's prizes from its sponsor (0391; Steve, Dec 2026: "if a sponsor
  wanted to reward a gift card to the winners ... or 15% off"): Bones prizes
  stay Hound's; these are the sponsor's own, given as codes. Each prize
  (`sponsor_prizes`, up to 12 a Global) is for places (1st, 2nd-3rd, Top 10
  ...) or everyone who played, with what it is, how to use it, a link (the
  sponsor's when blank), and a code each (`sponsor_prize_codes`, a pool Admin
  pastes, one a line) or one code for all. Set under the sponsor in Create and
  on the Global's sponsor button (`SponsorPrizesEditor` inside
  `SponsorEditor`'s `withPrice`; `saveDraftGifts` after the Global and its
  sponsor save). When the Global pays its places, a deferred trigger on
  `challenges.places_paid_at` hands them out at commit
  (`sponsor_prize_award`), so the game's places are written by then: the
  places are `global_final_places` (the newer games' `<game>_players.place`,
  Golf's `golf_positions`, the rest ranked as `pay_global_places` does; a new
  game with its own pay and places joins its list), ties win every place
  they're in, test accounts never. Each winner gets a push (`golf_notify`
  kind 'prize'; `send-golf-notification` must be deployed with it). It runs
  again on Admin's save, so a winner waiting for a code gets the next one
  added, and an old Global's prizes go out when its winner first looks
  (`my_sponsor_prizes`). The challenge page shows them before the end
  (`SponsorPrizesCard`: a gift and a line a prize, under the sponsor line)
  and, after, the winner's code to copy and "Use it" to the page
  (`note_sponsor_prize`: seen, copy, visit). Admin → Overview → Games →
  Sponsor prizes (`admin_sponsor_prizes_overview`: won, saw, copied, opened,
  codes short) and Needs you when a Global ends within 3 days, or has ended,
  short of codes; the sponsor's report and PDF get a line a Global (counts
  only, never who won).
- Giveaways (0532; Steve, Dec 2026, from the partners plan: "3 milestones is
  enough", "A plain I'm 18+ tick is enough (do not want to store or take in PII
  data)", "tangible prizes should stay US-only, unless the brand is outside the
  U.S.", "Shipping will initially come from brand"; GV1-GV7 on the design
  canvas). A prize is for places, everyone, or a goal (`sponsor_prizes.goal`, up
  to 3 a Global, Steps, Distance and Journey only: miles for a miles Distance or
  a Journey, else steps, `prize_goal_unit`), awarded as it's reached
  (`sponsor_goal_award`, as the page is read and by pg_cron
  `hound-sponsor-goals`, until 2 days after the end; one push for the biggest
  goal reached). Its kind is a code, a gift card link (the code is the
  https:// link) or mailed by the brand (`ship`: a claim code and the brand's
  link; Hound never takes an address; countries default to US), with its value
  (`value_cents`, for the tax line), a use-by day and countries
  (`prize_country_ok`: a winner elsewhere isn't awarded, and the place doesn't
  pass on). Codes show only after the one-time "I'm 18 or older" + official
  rules tick (`prize_ok`, `sponsor_prize_confirm`; `prize_json`'s `check`): the
  award is made either way, pool codes wait. The challenge page
  (`SponsorPrizesCard`): the goals as a bar with a gift each and your total, the
  places, "Prizes for adults 18+ in the US · No purchase needed", Official rules
  (`PrizeRulesSheet`, made from the prizes; says Apple and Google aren't
  involved), and an unseen prize as its moment (`PrizeMoment`). Your prizes
  (`YourPrizesScreen`, the Hound tab's tile once there's one, `my_prizes`).
  Never on Paw Slots, Craps or Roulette (`prize_kind_ok`: the stores' gambling
  rules). Admin's Sponsor prizes card: goal prizes, winners waiting on the tick,
  and anyone with $2,000+ in prizes this year (`taxPeople`).
- The report (0370, Steve, Dec 2026: "build the mechanisms to get to the
  reports easy for me, as well as make a shareable PDF"): one per sponsor,
  everything it's on together, every game's campaign and every Global
  (`admin_sponsor_full_report(sponsor, from, to)`: the totals, a day by day,
  each campaign by placement with the game's extras, each Global with its
  players and placements and a Golf hole), on `SponsorReportScreen` (route
  `SponsorReport`): All time / This month / 30 days / 7 days, and Share PDF
  pinned at the bottom (`sponsors/sponsorPdf.ts`: pdf-lib on the phone, so it
  ships by update; their colour and logo across the top, the totals, the day
  by day, each game and Global; saved to the cache and handed to the share
  sheet; the standard fonts are Windows-1252, so text goes through `safe()`).
  Ways in: Overview → Games → Sponsor reports (`SponsorReportsCard`, every
  sponsor, from `admin_sponsor_index`), Report on each sponsor in Publish →
  Sponsors, the chart icon on a sponsored Global's row in Publish →
  Challenges, and Needs you once a sponsor's game or Global ended in the
  last 30 days with no PDF sent since (`due`; `note_sponsor_report` logs
  opens and PDFs in `sponsor_report_log`). Counts only, test accounts left
  out.
- What they paid (0371, Steve, Dec 2026: "add a place for cost/pricing for
  each challenge that the sponsor participated in ... what they paid and
  the activity generated. This will help in understanding their value"):
  `sponsor_deals`, a price for each thing a sponsor bought (a game's
  campaign, a Global, or a payment on its own like a package; one per game
  or Global), Agreed / Invoiced / Paid with its dates and a note, in cents.
  Admin only, its own table: a Global's row is readable by anyone signed in,
  so a price never goes on it. A Global's price is also set as it's made
  (Steve, Dec 2026: "Where do I put in ... how much I'm charging when I
  initiate a global challenge"): "What they're paying" under the sponsor in
  Create and on the Global's sponsor button (`SponsorEditor`'s `withPrice`:
  dollars and Agreed / Invoiced / Paid; `saveDraftPrice` after the sponsor
  saves, the sponsor of a new one found from the Global; `draftPriceFor`
  fills it back in; clearing it or None takes the price off). Set on the sponsor's report ("What they
  paid": each thing with its price or Set price, + Add a payment;
  `SponsorDealSheet`, `admin_save_sponsor_deal` / `_delete_`), which shows
  booked, paid, owed and the cost a person reached, a 1,000 views and a link
  tap (`admin_sponsor_value`: each price against everything that thing
  brought over its whole run, not the date chips; `sponsor_item_reach`).
  Share PDF carries it while "Put the price and its value in the PDF" is on
  ("What it cost, and what it brought"). Sponsor finances
  (`SponsorFinanceScreen`, route `SponsorFinance`, from the Sponsor reports
  fold; `admin_sponsor_finance`): booked, paid, owed, overdue, what's owed
  oldest invoice first, each sponsor's spend against its reach, the last 12
  months. Needs you shows an invoice unpaid 30 days on. One currency for now
  (`currency`, USD unless set; totals don't split by currency).

## The leaderboard from inside a game

The newer games (Kennel Lanes, Hound Pinball, Hound Range, Putt-Putt, Ramp
Roll, Breakaway, Cricket Nets, the 3-Point Contest, Hound Dunk, Hound Craps, Punt, Pass & Kick) open their board over the game (Steve, Dec 2026: "How do I
see the leaderboard from these screens ... unless you go in through
challenges"): the place on the game's strip ("3rd of 30") is a button with
"Board ›" (`BoardButton` in `components/GameBoard.tsx`), opening
`GameBoardSheet`, the same board as the game's card on the challenge page
(each game's own read: Top, Friends, Your club, or Hound Range's Bays), and
Breakaway's result and waiting screens have a Leaderboard row. A new game's
screen does the same: its board joins `GameBoardKind` and `load()` there.
The older games' screens link to the challenge page (`BoardLink`).

## How to play

A game's screen can show a "How to play" card (0336; Steve's sister, Dec
2026: "it would be good to describe how to play for some of the games"):
`components/HowToPlay.tsx` (`useHowToPlay`, `HowToPlayCard`,
`HowToPlayButton`) with a short guide per game (`fetchTrail/howTo.tsx`:
an id, a version and up to seven steps, each an icon and one short line
of about 60 characters, so it fits over the game's view on a phone without
scrolling). It shows once: closed (Got it or ✕), or
played past (the card gone after 1.5 s up without a close, e.g. the game
started; Steve, Dec 2026: a player tapped Play with it up and it came back
before every dunk), and the phone keeps that against the guide's version, so
bump `version` when the game changes and everyone sees it once more. The round ? brings it back.
`note_howto` counts seen / closed / opened again per game, and each game's
Admin card shows the line (`HowToPlayAdminLine`, or `getHowToStats` /
`howToLine`). Fetch Trail (over the trail before a run), Kennel Lanes
(`components/lanes/howTo.tsx`, over the lane while ready to roll),
Breakaway (`breakaway/howTo.tsx`, over the field before a run),
Putt-Putt (`puttPutt/howTo.tsx`, over the course, its ? top right), Ramp
Roll (`components/ramp/howTo.tsx`, over the lane while ready), Hound
Pinball (`pinball/howTo.tsx`, over the table before a ball), Hound Range
(`range/howTo.tsx`, over the range while ready), Cricket Nets
(`nets/howTo.tsx`, over the pitch while ready, after the day's lesson), and in
3D the Shootout (`shootout/howTo.tsx`), Golf (`golf3d/howTo.tsx`), the
Home Run Derby (`ballpark/howTo.tsx`) and H-O-R-S-E (`horse3d/howTo.tsx`)
have one, and Hound Chess (`chess3d/howTo.tsx`, in a game) and the 3-Point Contest
(`threept/howTo.tsx`, over the court before a round), and Hound Dunk (`dunk/howTo.tsx`,
over the court while ready), and Hound Craps (`craps/howTo.tsx`, over the table), and Punt, Pass & Kick in 3D (`football3d/howTo.tsx`, over the field while ready). Steve: every new interactive game gets one.

## Miles challenges

A miles Distance challenge (kind 'distance', unit 'miles'; 0304, Steve, Dec
2026: a friend's "100 miles in December") can give each person their own
goal (`challenges.distance_per_person`: `distance_goal_mi` is each person's;
`MilesCard` shows everyone's bar to it, the group pieces hide) and take
miles by hand (`hand_miles_cap`, the creator's daily cap, off by default;
friends' and community challenges, Create → Miles by hand; a community one
takes both through `publish_community_challenge`, 0305, and can run 31 days,
a whole month: Steve, "makes more sense for a Community Challenge where folks
can join as needed"). Hand miles (`hand_miles`:
walk / jog / run, the day, the miles) go on any day from the first to
today, so missed days can be caught up, and can be changed or deleted while
it runs (`AddMilesSheet`, the same sheet filled in; Steve: "super easy and
clean to set miles and modify if required"). They join the day's progress
server-side: `progress_snapshots.raw_distance_mi` is the phone's,
`hand_mi` the hand miles, `distance_mi` the two added
(`progress_snapshots_miles_by_hand`, named to run after
`progress_snapshots_keep_steps`), so the board needs nothing new. "Add
miles" is pinned to the page. Admin → Overview → Games → Miles challenges.

What counts (0307, Steve, Dec 2026: a tester's bike miles counted): a
miles Distance challenge that counts logged workouts takes walks, runs and
hikes only (`challenges.miles_on_foot`, the default for new ones; the
same rule as a Journey, `isOnFoot` in `challenges/milesCount.ts`) or rides
too, the creator's pick in Create and on the challenge's card
(`set_miles_on_foot`), and each person can leave out any of their own
workouts (`challenge_workout_skips`, keyed by the workout's id;
`skip_challenge_workout`). The phone does the counting (`deviceSync.ts`
and `MilesCard` share `milesCount`); a day it read workouts on but none
counted goes through `set_my_miles_days`, since an app write of 0 keeps
the old number (0115).

Rides only (0525; Steve, Dec 2026: "2027 bike miles, 2027 workout miles
(runs/walks/hikes), and 2027 miles (all step activities)"): the third choice
beside On foot and Both (`challenges.miles_rides_only`, `set_miles_counts`
'foot' | 'rides' | 'both'; 0307's `set_miles_on_foot` clears it), counting
`isRide` in `milesCount.ts` (Cycling, Spin, a Peloton workout past the Tread's
speed). An every-mile challenge on Android takes a day's ride miles off Health
Connect's Distance (`androidRideMiles` in deviceSync.ts), since that is every
app's; iPhone's walking + running distance has none.

Telling a Peloton tread bootcamp from a bike one (both reach Health as
"Cross Training" with walking + running miles; a workout's
`steps_during` only shows whether a watch was on): 0308 saves what Health
knows about the last 3 days' workouts with miles and the mixed kinds in
`workout_history.signals` (`health/workoutSignals.ts`, the providers'
`getWorkoutSignals`; iPhone: statistics Hound may read, metadata,
activities, HealthKit's total distance; Android: Health Connect's
segments). A diagnostic, read only in the SQL Editor (the query is in
0308's header). Steve decided against a pace rule (Dec 2026). What it
showed: Peloton saves each workout's top and average speed while moving
(`HKMaximumSpeed` / `HKAverageSpeed` metadata; `maxSpeedMps` on a
`WorkoutSample`), so `onFootWhy` in `milesCount.ts` calls a Peloton
workout with a top speed past the Tread's 12.5 mph a ride, and a Peloton
Cross Training within it, with miles, on foot (a tread bootcamp counts);
without a speed, or from another app, the name decides as before. The
card says why ("a bike, top speed 27 mph").

## Extended distance

A long miles challenge with goals each (0423; Steve, Dec 2026: "For the year
challenge or any distance challenge, I like the mockup and want to build it.
Let's name it something like 'extended distance', so we can choose any mileage
as well as time, with defaults to end of year, 365 days"; the Yr1-Yr6 row of
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "2,027 in 2027"): Create → Distance →
miles → the Extended distance switch (friends', a club's and community
challenges, and Globals since 0430: Steve, Dec 2026, "Add Extended distance to
Globals"; `extended_setup` takes an admin's Global, joining open to the last
day, never a world tour, and the Global's places still paid by miles at the
end). How long: All of next year (the default in November and December,
starting Jan 1), To Dec 31, 365 days or Pick days (7 to 366); each person's goal
any number (365, 500, 1,000 or the year's number, or typed). Create makes it at
its usual length (a community one 31 days at most, a friends' one 45) and
`extended_setup` stretches it (`challenges.extended`, `distance_per_person`,
the length, the goal, a later first day, joining open to the end; only its
creator, before anyone else joins). The app infers `Challenge.extended` from a
Distance with goals each running past 45 days (a server before 0423 has no
column to read); `ExtendedDistanceCard` asks the server (`extended_state`).
Someone who joins after the first day gets the miles left in the time left
(`challenge_participants.goal_mi`, set as they join, `extended_on_join`), or
takes on the whole goal (`extended_set_my_goal`). The card, above MilesCard
(which keeps Add miles and the workouts, `hideGoals`): a ring to your goal with
a tick where the pace is today (your goal spread evenly over your days), ahead
or behind, when you'd finish at your pace, a day's miles to go, months on pace,
what's left, a bar a month against its share, everyone together and on pace,
and everyone against their own goal (`AroundYou`). Reaching your goal
(`extended_check`, as the card is read and hourly by `hound-extended-distance`):
the Distance Finisher badge (`distance_finisher`), `extended_config.finish_bones`
(500) and a push, and the moment over the page once (`extended_seen_finish`).
On the 1st to 3rd of each month a push with last month's miles and whether
you're on pace (`extended_tick`, `extended_month_pushes`, Settings' News and
challenge invites; data type 'extended' opens the challenge). Admin → Overview →
Fitness → Extended distance (`admin_extended_overview`,
`admin_set_extended_config`: the switch, the finish Bones, the monthly push).

## Walk Around the World

A world tour (0402; Steve, Dec 2026: "a visual that shows our total effort as
an avatar going around the world ... hitting certain countries, especially the
major ones and having an alert"; "Build both map and globe, push for big
countries, add a city in Vietnam, China and a city in Ghana or Nigeria and
South America"; the "Walk Around the World" row of
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY) is a Distance pool in miles whose
`challenges.world_tour` is on: the Global template's 24,901-mile pool turns it
on as it's made (`world_tour_default`), and `admin_set_world_tour` for any
miles pool. Everyone's miles walk one pack along `world_stops`, the server's
route: New York, Rio de Janeiro, Lagos, London, Paris, Rome, Cairo, Dubai,
Mumbai, Singapore, Ho Chi Minh City, Beijing, Tokyo, Sydney, Los Angeles and
home, each a share of the goal (the real great-circle miles, scaled to the
loop). A trigger on `progress_snapshots` (`world_on_progress`) marks a stop
reached as the pool's total passes it (`world_reached`: the day, whose walk
took us over, the hounds from that country), and a big country's stop (Brazil,
Nigeria, the UK, France, Egypt, India, China, Japan, Australia, the US at Los
Angeles, "Back in the US!", and home) is a push
to everyone in the challenge (`world_push_due`, pg_cron every 30 minutes, their
9 AM to 8 PM, Settings' News and challenge invites, the latest big stop only,
once each; `send-board-push`, data type 'world'). Laps (Steve: "keep an Around
the world leaderboard ... As we grow in users, it should be faster to
complete"): home isn't the end, the pack sets off again, and each lap round is
kept (`world_laps`: how long, how many walked); `world_state`'s `records` is
every lap of every tour, fastest first, in days for 24,901 miles, and the card
sets this lap's pace against it.
The challenge page (`world/WorldCard.tsx`, in place of the Distance pool's
trail): a globe in 3D on 1.3.0 (`world/globeWorld.ts`, plain three.js behind
`Globe3D.tsx`'s lazy require: the Earth painted on the phone from the outlines,
drag to spin, back to the pack after 4 s) or the flat map (`world/WorldMap.tsx`,
every phone, and Map on a 3D one, kept on the phone `hound.world.view`); the
countries are `world/worldShapes.ts` (Natural Earth 1:110m, public domain,
simplified; generated), the geometry `world/geo.ts`. Then the lap's miles and
the next stop, the passport (a stamp a stop; Mine: the stamps your miles were
in), what your miles did, miles by country and the record. A new stop shows
once, over the page (the moment: the map zoomed on the country, who took us
over, the hounds from there; Stamp the passport, Share; `note_world_moment`).
Home is the Globetrotter badge for everyone who walked. Admin → Overview →
Games → Walk Around the World (`admin_world_overview`).

## Clubs for games

A club can be for a game (0386; Steve, Dec 2026: "I want to be able to create
clubs dedicated to certain challenges. Maybe we can add a sports pill here.
All the challenges that we've done, I want to be able to initiate them from
the clubs instead of global - in case there's no interest"; mock-up Club1-4 on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): a Sports sport (a trophy) and the
club's games (`clubs.games`, up to 8, any club kind; `ClubGamesPicker` on
Start a club and Edit; `ClubBadge` takes the first one's icon, `games`). The
club's page leads with Our games (`clubs/ClubGamesCard.tsx`, from
`club_games_state`: each game with the one running for the club, Play / Join,
or Start one) and Start a game for the club (`ClubGameStartScreen`, route
`ClubGameStart`): Our games or Every game; a game with nothing to pick but its
length (`CLUB_QUICK_KINDS`, the server's `club_quick_kind`) starts there
(`club_start_game`: a friends' game, not a Global, `challenges.club_id` set,
Move points on, joining open until day 3, `club_challenge_open` lets a club
game join past the first day, posted with the club's push through
`post_to_clubs`); the rest open New challenge with the club set. Any member
can start one, and a club runs as many at once as its members start (0388: only a double tap, the same game by the same person within a minute, is caught, and it hands back the one just made). Our games' Join joins first (`join_club_challenge`, which since 0389 also takes a game with the club's `club_id` that was never posted) and then opens it: a friends' game is only readable by its players, so opening it first errored; a closed one says Closed. A club game's page has the club strip ("Hoop Hounds club game ·
Club ›") and, once it's over, Run it again (`ClubGameStrip`,
`challenge_club`). The ten games that were Global only (the 3-Point Contest,
Cricket Nets, Breakaway, Kennel Lanes, Punt Pass & Kick, the Shootout, the
Derby, the Title Bout, Daily Doors, Pack Wars) are club games too (0387: set
up as a club game is made, no Bones prizes, Paw Coins or per-play Bones, the
board's places at the end); their cards leave "prizes in Bones" out when
there are none (`clubPrizes`). How each is set up (0387, `club_game_on_create`,
`club_game_check`): every prize 0 (places, per-play Bones, the Derby's sign),
Move points on; the Title Bout is a week only (one player spars the sparring
hound; a club champion gets no Belt); Daily Doors has no Bones behind its
doors and no Doorbell Ring (`doors_state`'s `club`); Pack Wars starts with
two packs and opens the 3rd at 8 players and the 4th at 16 (`pack_state`'s
`club` and `packs`, which `PackWarsCard` draws), 7 to 30 days. A club game
settles by its board (35 / 25 / 15, 5 for playing) with its own push
(`<kind>_pay`, or `club_game_notify` for Doors and Pack Wars), never through
`pay_global_places`. `club_kind_ok` (posting to a club) takes the
newer games too (`CLUB_KINDS`). Admin → Overview → Fitness → Clubs for games
(`admin_club_games_overview`). A new game that a club can host joins
`club_kind_ok` / `CLUB_KINDS`, and `club_quick_kind` / `CLUB_QUICK_KINDS`
when it needs no options.

Club challenges stay open (0422; Steve, Dec 2026: "As the creator of challenges
in Clubs, I want to be able to modify them if they close after a few days for
people. Club challenges should be open, especially for new users who join a
club"): a challenge in a club, started for it (`club_id`) or posted to it
(`club_posts`), takes new players until it ends (`club_challenge_open`,
`challenge_in_club`; it closed on day 3, or a day after it started, before), so
someone who joins the club next week still sees it in Our games and Up next. A
Global or a community challenge posted to a club keeps its own window, and a
Chase with a head start its roles'. Whoever made it, or the club's owner or
organizers, can close it to new members and open it again: "Open to new
members" under the club strip on its page (`ClubGameStrip`,
`club_challenge_set_open`, `challenges.club_join_closed_at`). A creator can
post a challenge to a club any time before it ends. The strip shows for a
challenge posted to a club too ("In Hoop Hounds", `challenge_club`'s
`started_here`). Admin's Clubs for games card counts the late joins
(`admin_club_joining_overview`: after when they'd have closed before, and how
many by people new to the club) and the closes and reopens.

## Your clubs on the Clubs tab

With many clubs the tab leads with what matters (0407; Steve, Dec 2026: "make
the club tab scrollable or collapsible ... maybe even by type"; he picked D of
the "Clubs tab with many clubs" row on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
up to 3 pinned clubs as big cards (hold a club to pin or unpin, `pin_club`,
`club_pins`, dropped on leaving), then Something new (clubs with challenges to
join since you last opened them, club_row's `new`, with a red count; while
nothing is pinned it's always there and highlighted: "Something new should
always highlight if nothing is pinned"), then "All N clubs", which opens Your
clubs (`YourClubsScreen`, route `YourClubs`: a search, a chip per type with
Walking, Hiking and Cycling as one, "Walk, hike & ride", something new first
then A to Z, a pin on each row). With 4 clubs or fewer they're all listed on
the tab, pinned first. Every club's row says what's going on in it
(`clubLine` in `clubs/clubsTabView.ts`: new challenges, a club game you're in,
open ones, its race group, who's fasting now, else its members), from
`my_clubs_tab`. New public clubs flag the Clubs tab (Steve: "the Clubs tabs
stay flagged when there's a new public Club created"): `clubs_badge` counts
public clubs made since you last opened the tab (`profiles.clubs_seen_at`,
`mark_clubs_seen`; not yours, not a test account's), and they show as "New
clubs on Hound" with Join that visit; a challenge started in or posted to one
of your clubs already flags it. Admin → Overview → Fitness → Clubs tab
(`admin_clubs_tab_overview`, `note_clubs_tab`).

## Community challenges

Since 0434 they're in Games → Join's Community chip (see The five tabs); what
follows about the Clubs tab is how they were listed there.


Clubs → Community challenges lists the featured ones (Admin → Social →
Community challenges → Feature) and, while Admin's switch is on, Popular
this week: listed ones with at least Admin's number of people
(`club_config.community_popular_min`, default 1, 0306; it was a fixed 3),
most joined this week first. New ones you could join flag the Clubs tab's
badge (`community_new_count` in `clubs_badge`) and the sub-tab ("Community ·
N new") until you open it (`mark_community_seen`, `onClubsBadgeChanged`).
The Clubs sub-tab leads with the clubs (invites, Your clubs, Find a club),
then Pack Activities (Steve, Dec 2026: "I want to highlight the clubs").
Clubs → Publish your own opens Create on "Anyone with the code"; step 1's
"Who can join" is two cards (People I invite / Anyone with the code).

## Every new game runs on Move points

Steve's rule (Dec 2026, widened from the bigger games: "Move points should
be the thing now"): every new game and challenge is built on Move points,
not steps alone: steps plus every activity, what a Move points challenge
counts (`counts = 'move'`), so walkers, riders and lifters all play. That
goes for the big ones (a season, a league, packs over weeks, like
Gridiron Season, claude.ai/artifact/SLvFP2QxMMQYzJfuWPQqw9) and the daily
games alike (Kennel Lanes and Ramp Roll, 0313/0314, set `counts = 'move'`
when they're set up). Whatever activity unlocks (tries, frames, games,
runs) reads Move points, and the screens say "Move points"
(`stepsWord`), never "steps". A perk or a role reads a kind of Move
points (all of them, cardio, strength, the day's biggest workout, the
pack's added up), never a plain step count or a count of workouts. New
game designs, mock-ups and proposals start this way: don't write "steps"
for a new game.

## Move points

Move points (0270, `src/move/`) count every kind of movement: 1 point =
1 step's worth, a workout earns its minutes × its activity's rate
(`move_rates`, Admin → Bones → Move points; walking, running and hiking
are 0, their steps count). Everything comes from `workout_history`: a
watch's workouts in full, Log a workout's ('manual') up to
`move_config.hand_cap_min` a day (since 0276 that's also the limit on
logging: `log_workout` refuses what would go past it, and there's no count
limit unless Admin sets `workout_log_config.per_day`; Steve, Nov 2026), and Hound's own timed sessions ('hound':
guided routines and strength logs, timed by `move_session_start` /
`_finish`) in full unless a watch workout covers the same time. Each
workout keeps the activity and rate it was recorded with, so rate changes
apply forward. A watch or Health workout with no type ('other', "Workout"; 0280,
Steve, Nov 2026: a 3-hour Manual labor earned 9,106 at the flat 100 a
minute, and the watch and Whoop disagreed on its calories 2×) is scored by
heart rate instead: the phone reads Health a minute at a time
(`workouts/workoutEffort.ts`, iPhone only until a build adds Health
Connect's heart rate) and sends `workout_history.effort`; a minute with
`move_config.hr_walk_spm` steps is walking (nothing more, its steps
count), any other earns `hr_bands` by bpm above resting (Admin → Bones →
Move points), a minute with no heart rate the workout's own average once at
least half its minutes that weren't walking have readings (0548,
`move_effort_missing_rate`, workouts from `move_config.hr_fill_from` on), else
the 'other' rate. A workout's minute
steps (and its `steps_during`) leave out any source that wrote a step record
over 30 minutes long in that window, never Apple's own (`com.apple.health...`:
the watch, the phone, steps typed into Health) (`health/minuteSources.ts`; Jan 2027: a
WHOOP above the watch in Health's source order wrote a day as one record,
so treadmill minutes read ~7 steps each); with only such sources, or if the
filtered read fails, every source is read as before. Day totals still read every source. Unlike rates,
the levels apply to every recent workout when the phone next syncs. "Resting" is a steady baseline of Health's resting heart rate readings
from the days before the workout's own (a brand-new watch: that day's; `workouts/restingBaseline.ts`, `restingFor`):
the lower of the last 14 days' median and, with 3 readings, the last 3
days' median, never the latest reading (Steve, Dec 2026: WHOOP wrote 58,
the watch 52, and whichever arrived last moved a ride 480 points; a week of
high readings on vacation doesn't take points off, and back home it's
normal again in about 3 days). It's kept in `effort.rest`, and a workout keeps
the one it was first scored against (0548; Steve, Jan 2027: 53 became 54 in the
evening and two finished workouts lost 250 points): the phone reads it back
(`savedRest`) and the server refuses another (`workout_history_rest_lock`), so
only late heart rate moves a finished score. It's shown
(Steve: "add the resting HR somewhere visible"): Move's Today card ("Resting
heart rate 55 bpm ⓘ", today's baseline, `useRestingHeartRate`), each row
scored by heart rate ("By heart rate above 55 bpm", 0398's `rest` in
`my_move`'s effort) and a pill on Breathless beside Your zone. Rides (Cycling and Spin class; 0292, Steve, Nov 2026: a flat
195 a minute was more than a run's own steps, and the same easy or hard)
are scored the same way on their own levels (`move_config.hr_cardio_bands`,
`move_hr_cardio`; 40 above resting earns a brisk walk's 100 a minute);
with no heart rate at all a ride keeps its flat rate. Cross Training
(Peloton's bootcamps) is its own activity on those levels too (0293). A
short one scored by heart rate (under `move_config.short_min`, 10 minutes)
earns at most `move_config.short_cap` (100, a brisk walk) a minute (0362,
Steve, Dec 2026: a 5-minute Peloton cooldown scored 750 because the heart
rate was still up from the ride; "I don't believe a 5 min cycle is worth
750 steps"); Admin → Bones → Move points sets both, and Move's list says
"short, so 100 a minute at most" when the cap is what it earned. One
session recorded by two apps counts once (0293, Steve, Nov 2026: Peloton's
"Cross Training" and WHOOP's "Functional Strength Training" for one hour
earned 12,270): two watch or Health workouts overlapping for 80% of the
longer are the same, `move_dup_of` picks the one that counts (scored by
heart rate, then longer, then the lower rate) and the other is kind 'dup'
with no points; the phone drops the copy before saving too
(`sameSession` in `health/dedupeWorkouts.ts`). A copy inside another app's longer recording counts
once too (0394, Steve, Dec 2026: WHOOP auto-detected 7:46-8:17 inside
Peloton's 7:33-8:26 ride and both counted): the same activity, the shorter
80% inside the longer and at least half as long; a short set inside a long
session (a 10-minute core set in a bootcamp hour) still counts on its own. Each workout keeps the app
that recorded it (`workout_history.app`) and Move's list shows it: the phone
still saves the other apps' copies (`copies` on a `WorkoutSample`, from
`pickSessions`) so the counted-once one says WHOOP, Garmin or Strava, and
Apple's own apps say "Apple Watch" or "iPhone" (`appLabel`). A bootcamp
(Cross Training) counts toward the strength goal (0294, Steve: 25+ minutes
of weights; `move_strength_days`, `isStrength`). A workout's own steps come off its points, never below 0
(0277, Steve: they're already in the day's steps): `steps_during`, sent
by the phone from Health for the last 3 days' workouts when Today syncs
them, or a hand log's `phone_steps`. A challenge with `counts = 'move'` gets the
day's points added server-side (`progress_snapshots.raw_steps` +
`move_pts` = `steps`), so its board, results and prizes need nothing
special. Since 0289 that's every kind whose day is its own snapshot
(`move_counts_kind_ok`, `canCountMove` in `challenges/scoring.ts`: Most
steps, Streak, a steps Distance pool, a steps Hunt, Tag/Chase, Rally,
Soccer, Cricket, Baseball, Hoops, H-O-R-S-E, Golf, the Derby, the
Shootout, Bout, Title Bout), off unless the creator turns it on (Steve:
"intentional"), and an admin's switch for a Global before it starts, or until
anyone joins (`admin_set_challenge_counts`, 0299: a Global starting
"Today" begins at midnight, so the morning's steps and workouts count). In those, workout bonuses are off
because the workout is already in the Move points, except the game's own
sport (Steve): games call `game_sport_bonus` / `game_cardio_min` with
their challenge, Golf's `golf_workouts` keeps only golf. Since 0341
(Steve, Dec 2026: "build the Move points perks for both") two of them read
a kind of Move points instead: the Shootout's pace is strength Move points
today (`shootout_pace`: 1,500 takes 10 off the keeper's save chance, 3,000
takes 20), and Golf's power banks workout Move points besides golf's own
minutes (strength 1 a 50, the rest 1 a 100; rows with `mult` 0 in
`golf_workouts`, their `minutes` the points). New perks for older games
follow that. Anything that
reads steps across challenges must use `coalesce(raw_steps, steps)`
(`chess_steps`, `roulette_progress`), or a Move race leaks into it.
Numbers say "Move points" via `stepsWord(challenge)` (or `useStepsWord()`
under a `StepsWordProvider`: the challenge's page and each game's own
screen). Since 0291 the games that read steps per person and day can
count them too: Chess, Slots, Long Shot, Bullseye, Houndopoly, Daily
Doors, Pack Wars and Roulette. They read through the challenge:
`game_steps(ch, user, day)` (`chess_steps` plus Move points when it
counts them), `game_day_steps` (`daily_step_totals` plus Move points:
Houndopoly, Doors, Pack Wars) and `game_workout_min` (0 in a Move
challenge, except archery in Bullseye), and the per-person helpers
(`slots_granted`, `longshot_granted`, `bullseye_granted`,
`chess_free_for`, `roulette_progress`, `doors_evidence`) have overloads
taking the challenge. The last 30 days (0301/0302,
`move_history_json`: Move points worked out per day, nothing stored, and the
steps the phone saved) are one card, `HistoryCard` in `src/move/`, with
Steps, Move points and Total tabs (Total = steps + Move points, what a Move
points challenge counts; Move points never include steps), in You → Stats &
records (steps from the phone's Health; the Move tabs once there are any;
`my_move_history`) and on Admin's page for a person (`admin_move_history`).
The week in review adds last week's Move points and steps + Move points,
each against the week before, once there are any (`recapHasMove` in
`home/weeklyRecap.ts`; it reads `my_move_history` quietly, `p_quiet`, 0303,
so Admin's "looked at their last 30 days" counts only the card). The challenge page adds today's Move points to the
phone's count for Houndopoly, Doors and Pack Wars (`withMove`). Strength goals (1 to 5 a week) are each person's own.

Movement snacks and Move together (0275, the second batch). On Move, the
snacks' row is at the bottom, under the strength goal (Steve, Dec 2026: "I
haven't seen anyone use it yet"). A snack is
"250 steps in 10 minutes" (`MoveSnackScreen.tsx`), counted by the phone's
own step counter (`packFunSensors.ts`); the server times it and pays
Bones up to the day's paid snacks (`move_snack_start` / `_finish`). The
nudges are the phone's own notifications, off by default, one in each
window you pick (`snackNudges.ts`, topped up from Today with no server
call). Move together is a guided routine with friends (Start a routine →
With friends): a pack like a pack fast (`move_pack_*`), each member's
timed session linked to it so the lobby (`MoveTogetherScreen.tsx`) and the
strip on the routine show everyone's progress; when two or more have
finished and no one who joined is still going, each who finished gets the
bonus. Invites are in Needs you; pushes are `send-social-push`'s 'move'
kind. All the numbers are Admin's (Bones → Move points).

## Breathless minutes

Breathless minutes (0315, Steve, Dec 2026: a user asked for WHOOP's /
Apple Watch's "10 breathless minutes a day"; mock-up
claude.ai/artifact/XGCRUATvoAsk5hiAYNgFq6, version B): minutes your heart
rate is at 75% of your max or more, all day, workouts or not. The phone
counts them from Health's heart rate (`breathless/breathless.ts`:
`countBreathless` fills gaps of up to 3 minutes between hot readings, since
a watch reads every few minutes outside a workout) and sends today and
yesterday to `record_breathless` (`useBreathless`). The max is the watch's
(the second-highest of 90 days' daily highs, at least 4 days, never under
165) or 220 minus your age (`pickMax`). Off until turned on: the
"Breathless minutes" checkbox (wizard and Settings), or Goals → Count
breathless minutes, which opens `BreathlessScreen` (turn on, then today's
chart, when, the history, how it's counted, the goal, Turn off). The
history (0316, `breathless/BreathlessHistory.tsx`; Steve: tap the bars, a
trend line) is 7, 30 or 90 days of bars against the goal with the 7-day
average over them; tap or drag to read a day. Past days the server lacks
are worked out from Health once and saved (`useBreathlessHistory`: a day
whose highest heart rate never reached the zone is 0 without reading its
samples, `getHeartRateDailyMax`; a day with no heart rate isn't saved, so
a late sync still fills it; `record_breathless` takes 120 days back). Once on, it's
a bar under Your day's rings (`home/BreathlessRow.tsx`). Android reads
heart rate from 1.3.0 (`HAS_HEART_RATE` in `health/nativeBuild.ts`; the
permissions are on `next-build-watch-fasting`). Admin → Overview → Fitness
→ Breathless minutes (`admin_breathless_overview`).

## Fasting streak

A fast can start up to 24 hours back, and the fast you're on can move its
start up to 24 hours before you pressed Start (0456; Steve, Dec 2026, a user's
fast "forgotten" overnight couldn't be put back the next morning at 12 hours).
Every fast started, ended, fixed or cancelled is logged (`fasting_log`, a
trigger on `fasts`; a cancel deletes the fast, so the log is the only trace),
with the app's failed starts, ends and cancels (`note_fasting_event`, from
`startFast` / `endFast` / `cancelFast`). Read a person's with
`admin_fasting_log(user)` in the SQL Editor.


The fasting streak is the days you fasted in a row (0324, Steve, Dec 2026:
"Streak should be the number of days fasted in a row - not just on
plan"; "I did a 23 hour fast, so it skipped a day"): any fast at least
as long as the shortest plan Hound lists (12:12, `fasting_shortest_plan()`,
PLANS[0] in `fasting/fasting.ts`; change them together) counts for every
day it covers, from the day it started to the day it ended
(`fasting_streak_days`), on plan or not. Rest days and one free miss a
week still don't break it. Ending a fast and a Fix both count it again
from the fasts (`fasting_restreak`); the 3/7/14/30/100 bonuses pay for
each milestone passed. "Days on plan" (the week's board, the 30 days)
still means fasts that met their goal.

Streak Bones you can see coming (0415; Steve, Dec 2026: "ways to collect
bones For fasting based on streaks. I think we do but is it obvious"; the
"Fasting streaks" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "Love the
fasting mockup. Build it"). Stops at 3, 7, 14, 21, 30, 50, 75, 100 and every
30 days after (`fasting_streak_bones`, mirrored by `streakBones` /
`streakStops` in `fasting/fasting.ts`: change them together), and the streak
multiplies the day's fast Bones, x1.5 from day 7 and x2 from day 30, by the
streak the fast makes (`fasting_streak_mult`, `streakMult`; `mult_7`,
`mult_30`, percents; `fasts.streak_extra` keeps what it added). All Admin's
(Bones → Fasting). On screen (`fasting/StreakLadder.tsx`): the ladder card
right under the clock while you fast and at the top between fasts (the stop
passed, the next lit, what's left; a free miss that held it), "Today's fast:
23 Bones at 16 h" under it, All › for every stop and the multiplier, and a
milestone reached is a moment over Fasting once (`fasting_milestones`,
`my_fasting_streak`'s `moment`, Share). Today: a pill under Your day's
Fasting ring from a 2-day streak ("🌙 5 · 2 to +100", `streakPillText`; a moon, since
the top bar's flame is the Hound streak),
opening the ladder (`Fasting: { ladder: true }`). The night-before nudge is a
phone notification with the fasting reminders (`fasting-streak`, 30 minutes
before your usual start, only when the next fast reaches a stop that pays).
`note_fasting_streak` counts the ladder, the pill, the nudge and the moment;
Admin → Overview → Fitness → Fasting streaks (`admin_fasting_streak_overview`).

## The Fasting page

Streamlined (Steve, Jan 1 2027: "I want the Fasting to be more streamlined";
FP1-FP5 on the design canvas, "Build as drawn"; the first of his "clean up many
of the pages"). Start or the dial comes first: between fasts a ready card (the
plan's ring, which opens the plan sheet, and "Stopped eating now · Change");
while fasting "Started · Fix" is inside the dial. Then the streak as one line
(`StreakLine` in `fasting/StreakLadder.tsx`: the days, the multiplier, a bar to
the next stop, this fast's Bones; it opens the ladder, which has Share), then
one "Fasting games" card (`FastingGamesStrip`: a tile a phase, tap to play,
Fast Points and Boards in its header, locked previews before a first fast, and
after a fast an orange "N to play · close at <time>" so the 12 hours aren't
missed). Never "Fast games" (Steve: "Fast, again, talks about speed"). No plan
chips on the page (the pinned Plan button is the one), rest days and who sees
you in a sheet ("Rest days & who sees you fasting"), Breaking your fast's tips
in a sheet, and Share this fast pinned beside Done.

## A club's page

Streamlined (Steve, Jan 2 2027, "All three as drawn" on the page cleanup's club
mock, `/mnt/project-files/page-cleanup/club-before-after.png`): one row of + Add
a game (a sheet: Start a game for the club, or Set up a challenge; it was Post a
challenge and Start a game for the club), Chat and Invite (a sheet: the code,
the QR and your friends); then "Games in the club" (`clubs/ClubGamesCard.tsx`),
each game once, Our games and Open challenges merged by id: a NEW one to join
first, what you're in, the rest running, then the club's picked games with
nothing running (Start, or its level: a game with options of its own, like Golf,
opens New challenge at Set the rules with the club set; a quick one opens Start
a game for the club; which games are listed is set in Edit, a pill across from the club's name for organizers, never a link in the games box: Steve, Jan 2027, it read as editing the game); a long press on a posted one still takes
it off. Then This week together with the top three, faces and "N members ›" (the
full list in a sheet, where organizers tap someone). Then tiles, only those that
apply: Race group (once it's on or someone trains with the club; its card opens
in a sheet), Meet ups (Pack Activities; Plan one starts one) and Rivalry
(organizers). Sheets are `clubs/ClubPageSheets.tsx`. A Fasting club keeps its
Fasting card first, the members row without the miles, and its pinned Start a
fast; someone not in the club keeps Join the club where the row is. A new thing
on a club's page is a tile or a sheet, not another card.

## Settings is a list

One list of rows like the phone's own Settings (Steve, Jan 2 2027, "All three
as drawn", the page cleanup; `/mnt/project-files/page-cleanup/settings-*`):
Account & profile, Notifications, Your look (opens the avatar sheet), What you
use Hound for, Today & celebrations, Together & privacy, Text size & distance,
Apple Watch (iPhone only) and Organization, each its own page in
`src/settings/` with the switches and words it had, then Delete my account as
a quiet line. Notifications shows every alert (no Advanced fold). Each row
pushes the Settings route with `{ page, fromList }`, so Back returns to the
list; anything that opens Settings at a place passes `page` (Customize Today's
What you use Hound for: `'uses'`). A new setting joins the page it belongs to,
so the list stays short.

## Fast together with a club

A pack fast can be a club's (0507; Steve, Dec 2026: "I want to start a fast
together with my Fasting club. I have too many friends to select"; FC1-FC4,
"Both"): Fast together on Fasting lists your clubs first (`fasting_my_clubs`,
one picked at most, friends you've fasted with leading the friend list,
`fasting_pack_mates`), and a Fasting club's page has Fast with the club beside
Start a fast (`fasting/ClubFastSheet.tsx`, `fasting_club_preview`). It asks
everyone in the club who can fast (16+, Fasting set up), friends or not, up to
50, never a blocked member (`fasting_club_invitees`); who can't fast just isn't
listed. One club fast a club in 20 hours (`fasting_club_today`), any member can
start it, one push each (a muted club gets the invite without the push).
Anyone already fasting, the starter too, joins with the fast they're on
(`fasting_start_club`). The Bones: a friends' pack still pays only when
everyone who joined ends on plan; a club pack (`fast_packs.club_id`) pays each
member who ends on plan once two have (`fast_pack_members.paid_at`, in
`fasting_pack_settle`). Admin → Fasting: Club fasts, 30 days
(`admin_club_fast_overview`).

## Recording activities and counting reps

Move → Record an activity / Count reps (0317, Steve, Dec 2026; "Record",
not "Start", so it isn't mixed up with Start a routine; mock-up
claude.ai/artifact/We2rZ5xVdk5St2d8Yd7wSp; `record/RecordReps.tsx` at the
top of Move, which becomes "Your walk is recording" while one is going).

- A walk, run, hike or ride (`record/RecordScreen.tsx`): the GPS through
  expo-location's background task (`record/recordTask.ts`, defined in
  `background/index.ts`; iPhone's background mode and Android's foreground
  service, as Pack Activities), the track kept on the phone
  (`record/recorder.ts`, AsyncStorage) so it survives Hound closing, and
  the distance and climb worked out in `record/track.ts` (fixes over 35 m
  off, jumps faster than the activity, and drift under 2 m are left out;
  no distance across a pause). `move_record_start` / `move_record_finish`
  save it as a 'hound' workout (walk, run, hike: 'steps', so its steps are
  its Move points; a ride: Cycling's rate) with its route (`move_routes`,
  500 points at most) and caps its miles at the activity's top speed. A
  watch or Health workout covering the same time counts instead, as for
  every Hound session, so one saved to Health counts once. Saved to Health
  with its route when the switch is on (`saveWorkout` in both providers,
  `HAS_HEALTH_WRITE`, 1.3.0), and on iPhone with an estimate of its active
  calories once Health allows saving them (`record/calories.ts`: ACSM's walk
  and run equations from the pace and climb, a ride's MET by speed, your
  weight from Health or 75 kg; Steve, Dec 2026: Hound's runs showed 0 calories
  in Fitness). Android saves them too from 1.4.0 (Health Connect's
  WRITE_ACTIVE_CALORIES_BURNED, `HAS_CALORIES_WRITE`; your latest weight from
  Health Connect when Hound may read it, else 75 kg).
  Health keeps the distance as the workout's total only, so the phone reads a
  workout's miles from its walking/running samples or else that total
  (`totalMiles` in iosProvider), and among copies of one session the one with a
  distance wins (Steve's 100-mile challenge lost his Hound runs to WHOOP's
  copies, which have none).
- Counting reps (`reps/RepsScreen.tsx`): a strength session (ref 'reps')
  finished with its sets, so Move points, bests and the strength goal come
  from `move_session_finish`; its Move points are by the rep, not the minute
  (0373, Steve, Dec 2026: "1200 is WAY too many for 45 squats ... it should
  be based on reps not time": each set's reps × `rep_config.per_rep` for its
  exercise, Squats 8, Push-ups 8, Lunges 8, Sit-ups 5, Shoulder press 5,
  Jumping jacks 4, Dumbbell curls 4, Other 5, at most a rep a second of the
  session; `rep_points`, kept as `workout_history.rep_pts` / `reps`, which
  `move_day_items` pays instead of minutes × rate; Admin sets them on Record &
  reps; Move's row says "45 reps"); `note_rep_counts` keeps how each set was
  counted and what −1 / +1 fixed. The counters are pure
  (`reps/repCount.ts`): the phone's motion (`motionStep`, the
  acceleration along gravity, peaks 0.6 s apart) and the camera's pose
  (`poseStep`: MoveNet's points, an angle at the elbow, knee or hip, or how
  high the hands are, per exercise in `EXERCISES`). Squats and lunges count side on or
  facing the phone (`squatDepth`; Steve, Dec 2026: "All of these are good
  squats", filmed from the front, where the knee's angle on screen hardly
  changes, and "most people wouldn't realize to turn to the side"): the
  depth is the knee's bend or the drop of the shoulders and hips from where
  you stand, in torso lengths, whichever says more, and the hips must drop
  too, so a bow doesn't count. Push-ups the same way (`pushDepth`; Steve,
  Dec 2026: "Not counting", the phone on the floor in front of him): how
  much of the gap between the shoulders and the wrists has closed since the
  top of the rep, or the elbow's bend if that says more; the wrists are the
  anchor (if they move, it isn't read). Close to the phone you fill the
  picture at the bottom and the points go, so a push-up past halfway that
  leaves the picture counts as having reached the bottom once you come back
  up. Too close (shoulders over 42% of the frame, or gone just after they
  were wide) says so: the chip reads "Too close: back up" and the coach
  says it once (the 'close' line in `coach.ts`). The camera
  (`reps/PoseCamera.tsx`, VisionCamera 5's frame processor running MoveNet
  through react-native-fast-tflite) and the model (`reps/poseModel.ts`,
  downloaded once from `rep_config.pose_model_url`) load only behind
  `HAS_POSE` (1.3.0), by require. Nothing from the camera is kept.
  `move_session_start` no longer closes a recording, so reps can be counted
  halfway round a walk.
  The screen stays on through the sets and rests, and through a guided
  routine (`useStayAwake` in `lib/stayAwake.ts`, expo-keep-awake; Steve, Dec
  2026: the phone locked mid-set, since watching isn't touching). A new
  screen people watch rather than touch uses it too.
- Your hound coaches every set (0348, Steve, Dec 2026: "have the Hound
  offering words of encouragement, roasting, 'get down lower', 'come on
  you got this'"; mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the
  coach rows): Hype, Drill sergeant or Roast me, picked on Count reps and
  kept on the phone (`reps/coach.ts`; before a pick, Settings'
  celebrations that roast you mean Roast me), never Roast me for anyone
  who told Fasting they're under 16. The lines are picked on the phone
  from what the counter saw (`coachSays`: the start, reps, halfway, the
  last three, the goal, a rep too shallow to count (`shallow` in
  `poseStep`), a slow one, a pause, a new best (kept on the phone), out of
  view), in the hound's speech bubble with a yip, bark, whine or howl
  (`assets/sounds/reps_*.m4a`, synthesized by
  `scripts/sounds/make_reps_sounds.py`, through `playSound`) and a buzz
  each rep (`CoachPieces.tsx`: your hound in its Kennel look with the
  coach's badge, its bowl a treat drops into each rep, paw stamps with ×
  for a shallow one). The skeleton is drawn in dog bones (`DogBone.tsx`);
  the depth bar's paw line is where a rep counts. Across the room
  (shoulders under 14% of the frame) or on a tablet the view goes big:
  the count huge, the hound and its words big, the edge flashing each
  rep. After a set, the hound's verdict and the paws. Each counted set
  tells `note_rep_counts` its coach, shallow reps, across and the barks
  (Admin → Fitness → Record & reps). From 1.4.0 your hound says its lines out
  loud (0425; Steve, Dec 2026: "Yes with reps coach"; expo-speech behind
  `HAS_SPEECH`, `speakLine` in `CoachPieces.tsx`): a big line (a form tip, the
  last reps, the goal) cuts in, a chatty one is dropped while the last is still
  being said, emoji left out, and Hound's sound setting turns it off with every
  other sound. "Your hound talks" on Count reps (`CoachPrefs.voice`, on by
  default, shown only on 1.4.0); each set tells `note_rep_counts` its `voice`
  (null on an older build), and Record & reps shows sets spoken, sets with it
  off and the people who heard it.
- What Hound did shows as Hound's (0320, Steve, Dec 2026: "we need to give
  folks the visibility into the things done by Hound"). Move lists the
  day's recordings first, a row each at the top of the day's list (time,
  minutes, steps, miles; Steve, Dec 2026: "list the activities and then
  clicking on it, expands the details"), which opens its card in place
  (`record/RecordingCard.tsx` with `embedded`, from `my_recordings`): "Recorded in Hound", its route with your hound at the
  finish, miles, minutes, pace and steps, Saved to Health, and Share (a
  'route' ShareCard: the route with your hound, the numbers). A walk's
  points are its steps, so Move's 0-point filter must never hide one.
  Every other Hound-made item (a routine, strength, reps) has the Hound
  label (`HoundBadge`). Your hound walks the route live too: `RouteMap`'s
  `finish` draws it at where you are (`useRouteHound`) on Record's map
  before and during the walk.
- Past ones (0321, Steve: "how do you find my Hound workout from yesterday
  if I wanted to share it"): Move → Your walks & rides (shown once there's
  one; `record/RecordingsScreen.tsx`) lists every recording, newest first,
  20 at a time (`my_past_recordings(p_before, p_limit)`), the same cards
  with the day. Sharing one counts (`note_recording_share`, through
  ShareSheet's `onShared`), and Record & reps on Admin shows who shared
  and who looked back (`recording_list_views`).
- While one is recording, Today shows it (0322, Steve: "the hound activity
  can show up inside the move circle on Today"): Your day's Move ring
  holds your hound with a red dot (amber when paused), "Walking" (or
  Running, Hiking, Riding, Paused), the live clock and the miles, and
  opens the recording (`useActiveRecording` in `record/`). It shows then
  even without the Move ring. `note_today_tap` counts 'recording_seen'
  and 'recording' for Customize Today's card on Admin.
- On the lock screen while it records (0332, Steve, Dec 2026: "can they
  show up as a live display on the phone lock screen"): on iPhone a Live
  Activity, the Lock Screen and the Dynamic Island (`record/liveLayout.tsx`,
  a 'widget' layout through expo-widgets' `createLiveActivity`; 1.3.0's
  widget extension already carries the Live Activity, so it ships by update,
  behind `HAS_3D`): the activity, the clock running on its own (a SwiftUI
  timer), miles and pace, a red dot (amber paused); a tap opens Record
  (`hound://record?from=live`). On Android a pinned, quiet notification
  beside the GPS one (`record/liveRecording.android.ts`): the time, miles
  and pace every 5 s, Pause / Resume without opening Hound, Finish and a tap
  open Record. Both are driven from the recorder's `emit`
  (`syncLiveRecording`, `record/liveCard.ts`), so the background location
  task keeps them current; `note_recording_live` counts them and their taps.
- Pace pings (0403; Steve, Dec 2026: "audible pings for pace in Hound recorded
  runs in general ... their pace for the last mile, and their overall pace - with
  the ability to mute"): at each mile (or km, the person's unit) a two-note chime
  (`assets/sounds/pace_ping.m4a`, `scripts/sounds/make_pace_sounds.py`; played on
  silent and over music, which ducks) and a buzz, and the split on Record and
  Android's lock-screen notification ("Mile 3 · 9:42 · avg 9:55";
  `record/pacePings.ts`, `newSplit` in `addFixes`, the count kept with the
  recording so it's said once). Record's bell mutes them, kept on the phone
  (`hound.record.pings`). Spoken pace ("Mile 3. Last mile, 9 42. Average, 9 55")
  is the next build's (`HAS_SPEECH`, 1.4.0: expo-speech, and iPhone's
  background audio mode in app.json, so sound plays with the phone locked; until
  then sound plays while Hound is on the screen). Until that build, a split with
  Hound in the background or the phone locked is also a notification with the
  phone's own sound ("Mile 3 · 9:42/mi", "Time 28:46 · 3.00 mi · Avg 9:35/mi",
  which a locked iPhone hands to the Apple Watch; `notifySplit`, one
  at a time, Android's own 'pace-pings' channel; Steve, Dec 2026: "I'm not
  hearing it when my phone is locked or app isn't open"); the bell mutes it too.
  `note_pace_ping` counts splits heard and mutes for Record & reps on Admin.
  Every spoken cue (a mile's pace, paused / resumed) goes through
  `record/voiceCue.ts` (Steve, Dec 2026, on a run with an audiobook: "the pace
  that was being said didnt finish" and "the volume on my audiobook and spotify
  went really low for the next 10 minutes"): the chime keeps the audio session
  (`keepAudioSessionActive`), the words wait for it, and the session is let go
  once they're done (`setIsAudioActiveAsync(false)`, which tells the other apps
  to come back up; on Android set active again, or Hound's own sounds won't
  play); cues queue rather than cut each other off. A new spoken cue on a
  recording uses it too.
- Auto-pause (0426; Steve, Dec 2026: "if I'm running in the city and come to a
  red light - I shouldn't have to click pause, wait, and then unpause"; AP1-AP5
  on the design canvas): about 8 s under the activity's moving speed (`STOP_MS`,
  `MOVE_SPEED` in `record/autoPause.ts`: the GPS fix's own speed, else distance
  over time) and the recording pauses itself from the moment it stopped being
  fast enough plus those 8 s; the first moving fix carries on, a new segment,
  so the stop is no distance and the pace and splits leave it out
  (`autoStep`, `autoStopSince`, `endStop` in recorder.ts; `movingMs` and the
  lock screen's `liveCard` subtract it). With it on the GPS sends a fix every
  second or so even standing still (`distanceInterval` 0), so a stop reaches
  the lock screen at once ("Auto-paused", amber; "Starts again when you
  move"), and with no fix at all the screen still shows it from 8 s after the
  last moving one. One switch an activity on Record, kept on the phone
  (`hound.record.autoPause`: runs, walks and rides on, hikes off), the chip on
  the live view turns it off for that recording (and puts the GPS back to a fix every 5 m, `restartLocation`; Dec 2026, the climb kept adding up after it was off), Pause / Resume by hand still
  work (a pause during a stop starts at the stop), a wait before the first
  step isn't counted as a stop, and the summary says "Auto-paused 2 times ·
  1:24" with the elapsed time. The Apple Watch records the same way from
  1.4.1 (Widgets and the Watch). A gap between fixes isn't a stop (Steve, Dec
  2026: a 10-minute run read 3:25 and a quarter mile, with 344 ft of climb on
  the flat: a locked phone can go 10-20 s between deliveries, and each gap was
  counted as a stop and its distance dropped): only a still fix starts one, a
  gap is a stop only if the ground across it was covered slower than moving
  pace, and with no fix at all the screen calls it a stop after `NOFIX_MS` (30
  s); a fix whose speed reads slow while it has plainly moved on (over 2x the
  moving speed across 4 s or more) counts as moving (`fixSpeed`). The climb
  counts a smoothed altitude (`altSmooth` in track.ts, a fifth of the way a fix,
  jumps over 40 m skipped) past the 3 m band, so a fix a second's wobble
  doesn't add up. The step counter decides too (`record/stepMotion.ts`; Steve, Dec 2026, a recording of a walk stuck on Auto-paused while its steps rose): 8 steps in the last 10 s is moving whatever the GPS says, a stop walked right through is taken back (time and distance), and Record checks it every 4 s, so no fix at all still keeps the clock running; a slow GPS speed is checked against ground covered over 4 s or more (`trail`), not the last fix. A two-note chime down and up and a buzz
  (`autoPauseCue.ts`, `assets/sounds/auto_pause.m4a` / `auto_resume.m4a` from
  `make_pace_sounds.py`, muted with the pace pings), and from 1.4.0 the words
  too, "Run paused" / "Run resumed" (Walk, Hike, Ride), for a pause by hand as
  well (Steve: "Can we also add spoken signals"). Ships by update: no new
  build. `note_auto_pause` keeps each recording's switch, stops and seconds on
  `move_sessions`; Record & reps shows them (`admin_auto_pause_overview`).
- Stop at a distance (Steve, Jan 2027, training for a 6 x 5K race: "click run
  and have dedicated distances, so Hound can stop me when I get to 5K"): Record's
  "Stop at" row (None, 1 mi or 1 km, 5K, 10K, Half; `record/target.ts`, kept on
  the phone for each activity, `hound.record.targets`). When the track crosses
  it, `addFixes` pauses the recording from the moment it crossed (`crossedAt`,
  an even pace between the two fixes), the distance exactly the target, so it
  works from the background task with the phone locked; a chime, a buzz, a
  notification while Hound isn't on screen and, with speech, "5 K done. 28
  minutes 46." (`targetCue.ts`, even with the pace pings muted). Record then
  shows Save it / Keep going (Resume, the lock screen's too, clears the target);
  a save stopped at its target doesn't resume first, so no fix lands past it.
  Phone only: the Watch's Record would need a build.
- Admin → Overview → Fitness → Record & reps (`admin_record_reps_overview`):
  who recorded what, Health saves, sets by method, fixes, problems
  (`rep_events`: the model didn't load, the camera was refused, no pose),
  and the pose model's address and the camera's on/off
  (`admin_set_rep_config`); how many were shown live on the lock screen,
  and the taps on them).

## Sharing a recorded workout

The workout share card (0504; Steve, Dec 2026: "I want to be able to see my 3D
Hound around a track, as well as the temperature ... a place for me to overlay
a picture or video ... should not have the QR codes or app store links ... add
calorie burn as an option ... I should be able to add metrics to the card";
WS1-WS6 on the design canvas, "Build now with my picks"; `src/workoutShare/`).
Share on a recording (Move's rows, Your walks & rides) opens
`WorkoutShareSheet`, not the generic ShareSheet: only "Hound: Fitness with
Friends" and the paw H, never a QR code or store links.

- Pictures: Track (the default on a 3D build: your hound in lane 1 of a 400 m
  track, the lavender trail how far round the last lap went), Route (3D, or the
  2D RouteMap before 1.3.0; trimmed 322 m at each end like the feed,
  `route.ts`), Photo (your own picture behind, from the library, your hound in
  the corner) and Sticker (see-through, Copy sticker puts it on the clipboard to
  paste over a photo or video in a story). The 3D stills are
  `trackScene.ts` drawn once out of sight by `TrackStill3D` (expo-gl's
  snapshot, as the year card's YardStill3D), behind `HAS_3D`.
- The sky (Steve: "Automatic sky with an override"): Auto is the run's own,
  dawn within 50 minutes of sunrise or sunset, day between, night otherwise,
  and rain or snow only when it really fell (`weather.ts`, Open-Meteo, free and
  keyless, asked once a recording with the start rounded to 0.1°, kept on the
  phone; the archive for runs past 80 days; by the clock without an answer);
  Dawn / Day / Night chips override it. The privacy policy says so.
- Numbers: the distance big, then four picked (`metrics.ts`: time, pace,
  calories, temperature to start; steps, climb, Move points, laps of a track),
  kept on the phone with the picture and size (Story, Post, Square). Calories
  are `record/calories.ts` with the latest weight from Health
  (`getWeightSeries`), else 75 kg; temperature °F for miles, °C for km.
- `note_workout_share` counts each share and sticker copy (and bumps the
  route's share count, as 0321 did); Admin → Overview → Fitness → Workout share
  card (`admin_workout_share_overview`).
- Video (0518; Steve, Dec 2026: "I want the video in 1.4.1", "for video round
  1, only iphones"): a 15 s, 720 x 1280, 30 fps MP4 of the hound running a lap
  and a bit of the track, the miles and the time counting up, ending on the
  card's numbers; the sky as the card's; no music. With the Route picture it's
  "Route video" (Steve, Dec 2026: "have my Hound run the purple line"): the
  hound runs the share card's trimmed route (route.ts drops every point within
  322 m in a straight line of the start and of the end, the feed's
  `social_trim_route` rule; nothing left means no Route picture or video;
  `route.test.mjs`, run in CI) (`videoRoute.ts`: scaled to 200 m,
  smoothed against GPS wobble, many laps of one loop run as the last lap and a
  quarter, like the Track video), the whole line pale ahead, on open ground
  with trees kept 55 m off it. Both: the hound framed above the numbers (a lens
  shift), a low front shot partway, two hops and a spin at the end, and the
  running count gone before the card's numbers come in (the first phone video,
  Dec 2026). Into and out of the front shot the camera swings round the hound
  at its distance (`orbit`), and the hops are low, so the head, hat and all,
  never reaches the brand line (the first route video, Dec 2026: it did at 5 s
  and 9 s); a route's field is lighter at dawn and moonlit at night
  (`DAWN_FIELD`, `NIGHT_FIELD`, a warm fill at dawn). The timeline is
  `videoTimeline.ts`, the world `videoScene.ts` (`frame(t)` draws any second on
  its own), drawn out of sight by `TrackVideo3D` (each frame a JPEG from
  takeSnapshotAsync) and put together by Hound's own Expo module
  `modules/hound-video` (AVAssetWriter, Swift, `platforms: ["apple"]`), which
  draws the two see-through layers (`VideoOverlay`: the shade and the brand,
  then the card's words fading in) and the counting numbers on each frame. The
  Video button shows only where the module is really there
  (`requireOptionalNativeModule` in `houndVideo.ts`, never the version: 1.4.1
  build 19 and older get the same updates without it), so never on Android or
  the web. Saving to Photos from the share sheet needs
  `NSPhotoLibraryAddUsageDescription` (app.json). Counted by `note_workout_video`
  (shared, failed, seconds to make) on Admin's Workout share card. Android's
  encoder (MediaCodec) waits for a later build.
- `.github/workflows/native-ios.yml` compiles the whole iPhone app (Watch,
  complications, widgets, native modules) unsigned on GitHub's macos-26 (Xcode
  26.6), free, on any PR touching native code or by hand: run it before paying
  for an EAS iOS build.

## Share cards open on Stats

Every share sheet opens on Stats (0545; Steve, Jan 1 2027: "a default one ...
with the details of the activity, without a picture of the Yard or Hound ...
sometimes, I do want the Hound to be the centerpiece (it all depends on the
audience)"; S1-S5, `/mnt/project-files/share-stats/`): `share/StatsCard.tsx`
(`statsOf`: the year, a fast, a moment, the Hound streak, the week, goals, a
challenge) is the first picture in `useCardPicture` (`stats`), with the yard
and hound pictures after it, or Picture for cards that have their own
(`own`). The workout sheet opens on Stats every time too (not kept), with the
Sticker's Numbers (a see-through list) and the hound on a Photo optional. No
card carries a QR code, store buttons or a link in its share text, the hound
ones included ("I don't want everyone to think I'm selling to them"); only an
invite and a rivalry's team code keep theirs (`hasCode`). The brand line is
always the full "Hound: Fitness with Friends" (Steve: "it highlights the
social aspect"). Share a fast (Fasting's result, `fastShare`) and Share my
streak (the Hound streak sheet and its stop moment, `streakShare`, kind
'streak'). A new share card gets a `statsOf` case.

Share today's Move (0546; Steve, Jan 1 2027, via Duet: "a share card of
today's Move screen, with options to include resting heart rate and breathless
minutes"; MV1-MV8 on the design canvas, "Perfect. Build it"): a Share pill
beside the number on Move's Today card (only above 0) opens `MoveShareSheet`,
the usual ShareSheet (Stats first; its `extra` slot and `onShared`) with ShareCard's
'move' kind: the total as "Move points" (Move's own number, steps + Move
points), Move's steps / strength / other bar, one workout in the line under the
day or up to 3 rows by points and "+N more" (a copy counted once shows once,
`moveShare.ts`), then resting heart rate and breathless
minutes under "Add to the card": each switch only where there's a number
(resting from Health's readings, breathless only for people who turned it on
and have today's heart rate), and both off every time the sheet opens
(Steve: heart rate is personal, the right card depends on who's watching).
`note_move_share` counts opens and shares (the picture, which switches were
offered and on, how many workouts); Admin → Fitness → Today's Move card
(`MoveShareAdminCard`, `admin_move_share_overview`).

Today's work (0549; Steve, Jan 2 2027, training for a race of six 5Ks: "a card
... that has the runs and walks ... work that Steve did today"; he picked B,
"Runs first", of TW A-C, `/mnt/project-files/todays-work/`): Move's Share sheet
has Today's work | Move points over the card (ShareSheet's `top`), opening on
Today's work on a day with a run or 2+ parts. ShareCard's 'work' kind, drawn by
`share/WorkShareCard.tsx` from `move/todaysWork.ts` (pure, node tests in CI): the
day's recordings and Move's list in order, each counted once, runs as tiles with
time and pace ("3 × 5K" when they're all one race), walks as thin lines, the last
walk after a run the cooldown; no runs, rides and hikes are the tiles, no
distance, the workouts with their minutes and Move points. A watch's walks and
runs take their miles from Health by id. A recording's seconds are the phone's
own moving time (`record/movingTimes.ts`, saved at finish), else start to finish
when it matches the minutes, else the minutes. Counted as 0546's picture 'work'.

What was this? (0547; Steve, Jan 1 2027, after 111 minutes of digging a bunker
came from Apple Health as "Other": "Is there a way to select what other is? Type
it in or select from a list"; he picked "No, build it as drawn" on whether the
kind should change the points): a workout from Health with no type (named Other,
Workout or Other Workout, `askWhatItWas`) has a "What was this?" pill on Move's
list, opening `WhatWasThisSheet`: a name (40), a kind from Log an activity's list
plus Cross training (`LABEL_KINDS`, the server's `workout_kind_activity`: change
them together; no walk or run, whose miles and steps come from Health), or both,
and names used before to tap again. The points never move: `move_day_items`
scores by what Health sent and only lists it under the kind's activity, so it
takes the kind's colour, its place in the strength / other split, the strength
goal, a race plan's strength day and the games' strength perks. Kept in
`workout_labels`, apart from `workout_history`, which every sync writes again. The
name shows on Move and the share card, never to friends or on Admin. Admin →
Fitness → Named workouts (`WorkoutLabelsAdminCard`,
`admin_workout_labels_overview`). Anything new that asks whether a workout was
strength reads `workout_activity_said`.

## Training for a race

Race plans (0404; Steve, Dec 2026: "Let's workshop 'training for a race'
functionality. I feel like we have the pieces in place"; the Rt1-Rt5 row of
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY; his answers: "keep the four and add
your own", "read from Health with the nudge, and if they aren't using Health,
allow for manual input", "Coaching in the ear, YES. Put it in the next build,
but I'll take the barks now", "Rewards keep as designed"; `src/train/`).

- Pick the race (`TrainSetupScreen`, route `TrainSetup`, from Move's "Train
  for a race" row): 5K, 10K, Half, Marathon or Your own distance, a race day
  (or No race yet and 6-20 weeks), a name, where you are now (Health's last
  28 days of on-foot workouts, `race_plan_history`; or typed in: runs a week,
  longest lately, easy pace; and Just starting / Some running / Raced before),
  the days you run with the long run's day, and Run / Run-walk / Walk it. The
  plan is built on the phone as you go (`plan.ts`'s `buildPlan`, pure: base,
  build, peak, taper; the long run from where you are to the distance's peak,
  at most +1.5 mi a week, every 4th week easier; the other runs about half
  the long run; one intervals or tempo run a week once there's a base, for
  runners with 3 days; a strength day on a rest day; race week two short runs
  and the race) and shown before Start my plan; `race_plan_create` keeps the
  weeks it's sent. Easy runs have a heart rate cap when Health knows your
  resting and max (`easyHr`: 70% of the way between them) and a pace.
- The plan (`TrainPlanScreen`, route `Train`): the weeks coloured by phase,
  this week's miles, the finish its runs point to (`predictFinish`), today's
  workout with Start with Hound / I'll use my watch, the week's days (Done:
  typed in without Health, `race_plan_mark`, at 4:00 a mile or slower), all
  the weeks, Pause (a plan with no race day moves on by the weeks away) and
  End plan; after the race, the finish card. Every day opens (Steve, Dec 2026:
  "I should be able to at least click the other days"): its target, its parts
  (repeats folded, "Run 4 min ×6"), what ticks it, how it was done, and Move to
  (0406, `race_plan_move`: a day of its own week, today on; onto a day with a
  workout not done they swap; next to another hard day asks first); All weeks'
  weeks open to their days the same way. A day gets done three ways
  (`train/DoneWays.tsx`; Steve, Dec 2026: "Start with Hound, Link from
  watch/wearable, Manually add"): Start with Hound (on the day), Link a workout
  (a synced walk, run or hike of its week that didn't tick it by itself:
  `race_plan_linkable` / `race_plan_link`, any distance, the race still 90%),
  and Add by hand (the Add miles look: distance, −/+ and quick picks, minutes;
  `race_plan_mark`). On Today's card, the plan's Today card and every open past
  day. A day takes more than one run (0442; Steve, Dec 2026: "I'm also going to
  need to link multiple runs to one training day"): Link ticks one or several
  (`race_plan_link_runs`, their miles added up, the race's 90% too), a done day
  has its runs listed with ✕ to take one off and Link another run (`DayRuns` in
  DoneWays.tsx, `race_plan_unlink`); `race_plan_day_runs` holds every synced run
  on a day (`done_source` stays the longest, `done_mi` / `done_s` the totals, so
  every read is as it was), and a run taken off is left alone by the ticking
  (`race_plan_unlinked`). A day typed in takes no runs (undo it first). A copy is never a day's run (0444, `race_run_copy` through
  `race_run_claimed`; Steve, Dec 2026: "Why does the training shows the same
  workout twice?"): Health's copy of a run recorded in Hound (Hound's own is
  kept, its time is the moving time) or another app's copy of the same session (WHOOP writes one of
  every workout, the same start and length, with no miles): Move's rule for
  the same session (`move_dup_of`), but the copy with the miles is the run.
- Ticked by itself: a trigger on `workout_history` (`race_on_workout` →
  `race_tick_day`) ticks the week's run a walk, run or hike covers (80% of
  its miles, 60% for intervals and tempo, 90% for the race; today's first,
  one run a day, `race_on_foot` by name), and a strength workout the
  strength day, so a watch, Strava through Health or Hound's Record all do
  it. Which run a workout ticks (0432; Steve, Dec 2026, a plan made on a
  Thursday: "it filled out the future races with my runs from earlier in the
  week"): its own day's, else one missed earlier that week, else the next one
  coming up, nearest first; a run from before the plan was made never ticks a
  later day (nor a strength workout a later strength day). Two or more runs on
  one day that are short alone tick that day's own run together (0442, in
  `race_tick_day`), and a run that had ticked a later day early moves back to
  them. `race_plan_state` catches up as it's read: a missed long, intervals or
  tempo run moves to a free day later that week, never beside another hard
  day (`race_catch_up`); anything else missed is missed.
- Rewards: a week with 3 runs in 4 done, `race_config.week_bones` (50); the
  race, any day of race week (no race near you: run the distance in Hound or
  on a watch), `finish_bones` (500), the Finisher medal (`race_finisher`) and
  the Finisher Collar (`collar_race`). Admin's numbers.
- Today: `TrainingToday` under Your day, only with a plan: the day's workout
  and its target, Start with Hound or I'll use my watch, or the rest day and
  what's next, and the week's miles. It opens and closes like Today's other
  sections, closed by default (Steve, Dec 2026: "to keep with the overall
  aesthetic"; `OpenKey` 'train' in `home/sectionOpen.ts`, not in the order):
  closed, one line ("Today: Easy run 2 mi") and a red count on `SectionHead`'s
  `badge` for today's workout not done and runs missed this week. Move's Train
  for a race row says In training (or Paused, Finished) with the race's name
  while a plan runs.
- Record coaches the workout (`RunCoach.tsx`): Start with Hound keeps it on
  the phone (`setCoachWorkout`), Record's pick shows it, and while it records
  the step you're on, what's left of it and the next, with a bark (fast
  parts) or a yip and a buzz at each change and a howl at the end; steps go
  by moving time or distance from where the last ended, kept with the
  recording. Spoken steps are the 1.4.0 build's (expo-speech with the pace
  pings).
- Club race groups (Steve: "Definitely have clubs able to host race groups -
  where folks can create a plan. Example a Hound 5K Club ... Folks in the
  club can see each other's progress"): an organizer sets `clubs.race_group`
  (a distance or Any, `set_club_race_group`) on the club's page
  (`ClubRaceGroupCard`, shown only once it's on or someone's training with
  the club: Steve, Dec 2026, "Host a race group, should NOT appear on every
  club") from Start a club / Edit the club, above the club's games, for Running
  and Mixed clubs only (`RACE_SPORTS`: "Sports should NOT have it";
  `RACE_GROUP_CHOICES`); members Start my plan with the club (TrainSetup with
  the club and its distance, `race_plans.club_id`) or Add my plan, and see
  everyone's week, miles and last run, and finish times (`club_race_group`).
- Admin → Overview → Fitness → Training for a race (`admin_race_plans_overview`,
  `admin_set_race_config`: the switch and the Bones).
- Your hound checks the plan (0410; Steve, Dec 2026: "Build it with Haiku
  (option to change models later), both checks, hound voice, as long as red
  flag is highlighted, they can start anyway if they want"; AiPlan1-4 on
  claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). The `race-check` Edge Function,
  on the dog photos' `ANTHROPIC_API_KEY`, the model Admin's pick
  (`race_check_config.model`, Haiku to start). Start my plan's first tap
  sends the plan's numbers in the person's unit (`checkFacts` in
  `train/planCheck.ts`, never a name) and the fixes the phone can make
  (`fixMenu`: more weeks, a shorter race, run / walk, a run fewer, start
  gentler, start lower); Claude answers red / amber / green flags with fixes
  from that list only (structured output), and a fix changes the setup, so the
  plan is rebuilt by `buildPlan`'s rules and checked again: the AI never
  writes the plan. Red is highlighted, never a stop ("Start my plan anyway").
  A check that's off, fails or takes over 10 s shows nothing and Start just
  starts; 12 start checks a person a day (`per_day`). The Monday check-in
  (`race_checkin_facts`, read on the server): after a light week (under 3
  runs in 4) or a strong one (all, the miles or more), asked once a week when
  Train or Today's Training opens (`race_plan_state`'s `checkin`, `useCheckin`
  in `train/PlanCheck.tsx`), on the plan and as a line on Today's Training
  (one more on its red count); an ordinary week calls nothing. Ease this week
  is `easeWeek` in plan.ts (the long run shorter, intervals and tempo easy),
  kept by `race_plan_ease_week`, which only shortens this week's runs. The
  hound's voice and the rules are the function's prompts. The privacy policy
  says so. Admin → Overview → Fitness → AI plan check
  (`admin_race_check_overview`, `admin_set_race_check`: the switches, the
  model, plans checked, flagged, fixes, started with a red, check-ins, eased,
  the cost, what it flags). Deploy with `supabase functions deploy race-check`.

## Rivalries: teams, codes and invites that sign you in

Rivalries (0411; Steve, Dec 2026: "when a user is somehow pre-registered (think
of inviting a team), then when they log in with email pre-registered, it
short-circuits the onboarding wizard ... colleges against each other, clubs vs
clubs (UGA club vs UAB club), school vs school, church vs school, company vs
company"; "Build rivalries with team codes, average per member scoring";
Roster1-6 and Code1-4 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY;
`src/rivalries/`). 2 to 8 sides over 3 to 60 days; a side's score is its
members' average Move points (`move_board_totals`, steps + Move points) from
the start to today, members with nothing counting 0 (`rivalry_scores`), so a
12-person church can beat a 40-person company. One side a rivalry.

- Who makes one: an admin (sides can stand alone), or a club's owner or
  organizer with sides that are clubs they run (`rivalry_create`; Start a
  rivalry on the club's page, `RivalryCreateScreen`, and on Admin's card). The
  maker captains every side and a club's organizers captain its side
  (`rivalry_captains`); joining a club's side joins the club too.
- Team codes: one a side, six characters (`rivalry_sides.code`), off / on or
  a new one from the captain (`rivalry_set_code`). "Got a team code?" is on the
  sign-in screen and You → Join a team (`TeamCodeScreen`): the team shows as
  the code is typed (`rivalry_code_preview`, callable signed out); signed out,
  Join keeps the code on the phone (`setPendingCode`) and it's used the moment
  they're in (`redeemPending` in RootNavigator).
- Invites by email: the captain pastes a list (`parsePeople`, "Name <email>"
  a line) on the team's page; an email already on Hound joins at once, the rest
  wait (`rivalry_invites`, a token each), and an account made with that email,
  however it signs in, is put on the side as it's made (`rivalry_on_profile`,
  a trigger on `profiles`). The `rivalry-invite` Edge Function (deploy with
  `--no-verify-jwt`, Resend's key) emails them in batches (`send`; Nudge
  re-sends to those not in, once a day) with a button to
  houndchallenge.net/j/<token>; `signin` makes the account for the invited
  email and returns a one-time sign-in the app redeems (`verifyOtp`), so a tap
  signs them in with no password. The tokens never reach a phone
  (`rivalry_invites_to_send` is service only and checks the caller captains the
  side), and the link never signs in an account that was on Hound before the
  invite or an admin's (`rivalry_invite_for_signin`, 'has_account': they sign
  in as usual and the invite is used after). 30 days, 10 uses
  (`rivalry_config`). Signed in, the link puts that account on the team
  (`rivalry_claim_invite`), which covers Apple's private email; the wizard also
  asks "Joining a team?" for a private-relay email while a rivalry is taking
  people (the 'team' step).
- The fast lane: someone a code or an invite brought in gets the welcome
  wizard's Health and username only (`SetupWizardScreen`'s `rivalryId`; their
  uses set to Steps & workouts and Games with friends when empty), then their
  team's page over Today. The rest is asked later on Today.
- Links: `useRivalryLinks` (`rivalries/rivalryLinks.ts`) handles hound://j/,
  hound://r/ and houndchallenge.net/j/, /r/ signed in or out. The site's
  `j.html` / `j.js` serve both (`rivalry_public`, signed out, nothing
  personal; `vercel.json` rewrites; the AASA lists /j/* and /r/*); Android's
  intent filters for them are in app.json for the next build.
- The team's page (`RivalryScreen`): the sides big, today's average and who
  moved, you for your side and Record a walk, your teammates (names and who's
  moved today, never their numbers), and for a captain the code (copy, share,
  on / off, new), Invite by email, Add everyone in the club, who's joined /
  opened / waiting (Nudge, Remove), and anyone who joined with the code to
  Match to an invite (`rivalry_match`). Today has a Rivalry section under Your
  day (`RivalryToday`, closed by default, `OpenKey` 'rivalry'; "UGA leads by
  420").
- Coming back each day (0413; Steve, Dec 2026: "Build the share card, live
  scoreboard and pushes"): pushes from `rivalry_push_due` (pg_cron
  `hound-rivalry-push`, at :07 and :37) through `send-board-push` and
  `rivalry_push` (Settings → Notifications → Rivalries,
  `profiles.alert_rivalry_push_enabled`; their waking hours; one of each kind a
  person a day in `daily_push_log`): 'rivalry_lead' when the lead changes by
  `rivalry_config.lead_margin` or more (the first leader isn't news;
  `rivalry_push_state`), 'rivalry_day' the standing at each member's
  `evening_hour` (6 PM), 'rivalry_final' the result once in the two days after
  (`rivalry_final_sent`); a tap opens the rivalry (`{type: 'rivalry'}`). The
  share card is ShareCard's 'rivalry' kind (the sides' bars, who leads, and the
  side's team code in the QR, `rivalry_share`; the share button by the
  rivalry's name, `note_rivalry_share`). The website's /r/ and /j/ pages show
  the live scoreboard (`rivalry_public`'s `board`, averages only), refreshing
  every minute while it's on, and the final score after.
- Admin → Overview → Fitness → Rivalries (`admin_rivalries_overview`,
  `admin_set_rivalry_config`): the switch, invites sent / opened / joined, new
  accounts and hours to join, how people came in, the fast lane, each
  rivalry's sides; Start a rivalry; the pushes sent and opened with a switch
  each, lead changes and score cards shared (`admin_rivalry_engagement`,
  `admin_set_rivalry_pushes`). The privacy policy says so.

## Invites that survive the install

An invite reaches a new account (0484; Steve, Dec 2026, for the Jan 1 launch:
"anything else that can get someone to be connected in under 30 seconds").
The website's friend, challenge and club pages copy their own link when a
store button is tapped (`copyInviteOnStoreTap` in `site/open-app.js`, said on
the page first), the welcome screen's "Got an invite?" pastes it (Apple's
`ClipboardPasteButton` on iOS 16+, so no Allow Paste question, else
`Clipboard.getStringAsync`), and a /f/ or /c/ link tapped signed out is kept
the same way (`useChallengeCodeLinks`' `signedOut`): `invites/pendingInvite.ts`
reads it (`inviteFrom`), shows who or what from the signed-out previews
(`friend_code_owner_name`, `community_code_public`, `club_code_public`) and
keeps it on the phone. Signed in, RootNavigator uses it (`redeemInvite`, after
the rivalry's `redeemPending`): the friend added, the challenge or club joined
with the usual calls, and a new account takes the team's fast lane (Health and
a username; the wizard's `invite`), then lands on the challenge, the club or
Today. Never matched any other way (no network or phone signals: Apple's
rules). Admin → Overview → Status → Invites that survive the install
(`note_paste_invite`, `admin_paste_invite_overview`).

## App errors

Every JavaScript error on a phone is kept and sent (0479; Steve, Dec 2026, before
the Jan 1 launch: "Let's build the app crashes work"): a screen that failed to
draw (ErrorBoundary, 'render'), any other uncaught error ('js') and one that
closes the app ('fatal'), through `installAppErrorLog` (index.ts, after
`installCrashCatcher`) and `recordAppError` in `diagnostics/appErrors.ts`. Each
is written to a file at once (synchronous, so a fatal one lands) with the
screen (`currentArea` in timeInApp.ts), version and update, and sent on the next
open (`flushAppErrors` in reportLaunch) to `note_app_errors`: grouped by message
with numbers and quoted bits taken out (`app_error_fingerprint`), the same one
again that day a count on its row, 50 rows a person a day, kept 30 days. Admin →
Overview → Status → App errors (`AppErrorsAdminCard`, `admin_app_errors_overview`:
most people first, versions, screens, the latest stack, the last ones in; test
accounts left out). Native crashes never reach JavaScript: those still come from
the phone's crash files. A new error boundary calls `recordAppError('render', ...)`
too.

## Everyone's first friend

Every new account starts as friends with the default friend
(`profiles.is_default_friend`, 0034; Steve). Those automatic friendships
(`friendships.auto`, 0480, set by `friendships_mark_auto` for a signup's first
minutes with no invite from them, and backfilled) can't start anything with
the default friend (Steve, Dec 2026: "limit pair streaks and others, unless I
initiate them ... I also want my actual friends and contacts to invite me"):
`friend_held(from, to)` refuses a pair streak ask, a DM and a challenge invite
to them (triggers on `pair_streaks`, `chat_members`, `challenge_invites`; a
group just leaves them out), `send-social-push` drops them from nudges,
gifts, bounties, comments and the rest (`social_held_recipients`), their walks
and reps don't show to automatic friends (`social_feed`, `social_can_see`) and
they're out of automatic friends' pair matches. The default friend starting
any of those with someone makes the friendship real (`friend_make_real`), and
a friend made by code, link or request is real. Admin → Overview → Status →
Everyone's first friend (`admin_default_friend_overview`,
`default_friend_set_real`): their friends with a Real switch each, the ones
they've played, chatted or paired with suggested first. A person's Admin page
has an Everyone's first friend switch (`admin_set_default_friend`), so the
role can move to another account. A new way for one person to ask another
for something checks `friend_held`.

## Return rates

Admin → Overview → Status → Return rates (0509; Steve, Dec 2026, from Roshan's
plan, for the Jan 1 group): of the people who joined on a day, how many opened
Hound again exactly 1, 7 and 30 days later, each on their own calendar day
(`admin_return_rates`: the last 90 days' joiners, all time, by join week and
day; `admin_return_people` for who, with a dot a day). An open is Engagement's
(0445's sources, with no 75-day limit: `retention_opens`), so before Time in
Hound's visits began (`since`) only the daily bonus marks one. A day counts once
it's over. Test accounts, the default friend and game-made accounts are out.
Admin only.

## Signup alerts by app

The new-user admin push says which app someone joined (0521; Steve, Dec 2026:
"indicate if they sign up for normal Hound or Hound Legends"; he picked N1
with the launch-week grouping, N2, sending Legends ones from the game, later).
A new profile waits in `admin_signup_alerts` until the app is known
(`admin_signup_app`: Legends from `game.players.made_here` or the game's
`from: 'hound-game'` sign-up metadata, then up to 2 minutes for its username;
Hound from `last_active_at`), else after 10 minutes "hasn't opened either app
yet". pg_cron `hound-admin-signup-alerts` every minute (`admin_signup_tick`)
hands what's ready to send-admin-signup-alerts' 'batch'; 3 or more sign-ups in
10 minutes go as one alert split by app, one every 10 minutes. A row is done
only when the function says Expo took it (`admin_signup_sent`), else it goes
again after 5 minutes, up to 12 tries. The numbers are `admin_signup_config`.
Each admin's switches: `admin_signup_push` and, under it, `admin_signup_hound` /
`admin_signup_legends` (Admin → Signup alerts); a person's Admin page says
"Joined in Hound" or "Joined in Hound Legends" (`admin_signup_app_of`). The
daily summary is split by app with who tried both. The alert never shows an
Apple relay address.

## Admins

Admin → Overview → Status → Admins (0506; Steve, Dec 2026: "remove or pause an
admin ... without running native SQL"; AD1-AD2): every admin, Owner / Active /
Paused, with the last changes (`admin_access_overview`, `admin_access_log`).
Only an owner (`admin_owners`) can Pause, Resume or Remove (`admin_set_access`),
never themselves, another owner or the last active admin. A pause sets
`profiles.is_admin` off, since every admin check reads it, and `admin_pauses`
remembers it for Resume. Adding an admin or an owner is still the SQL Editor's.

## Test accounts

Uploading an Android build to Google Play runs its pre-launch report: a
robot on Google's test phones taps through Hound, and "Continue with
Google" makes real accounts (name.12345@gmail.com, a few an upload; Steve,
Dec 2026). An admin marks them (0319, `profiles.is_test`: a person's page,
or Admin → Overview → Status → Test accounts, which also lists the
unmarked ones that look like a robot's, any age since 0443, with Mark all,
`admin_set_test_accounts`). A test account gets no daily emails (0437's
`email_plan`). It is out of every
Global that hasn't ended and can't join one (a trigger on
`challenge_participants`), and out of the user count (`admin_user_counts`,
the new-user push's "that's N users"), `admin_engagement`, the step ranks
and People you may know. Anything new that counts people or ranks them
leaves `is_test` out too (`is_test_account()`).

## Miles have to be explained

A day's miles from the phone count up to what explains them (0526; Steve, Dec
2026, after Google's reviewer login put 1,164 miles of a review phone's
made-up Health Connect history into Walk Around the World on about 105 miles
of steps: "What are potential ways to game the system and we must stop it";
he picked "miles must be backed, big days flagged"). On Android the phone
reads Health Connect's Distance from every app, and 0090's 150 a day was the
only limit, so: `progress_snapshots_miles_check` (a BEFORE trigger, named to
run after `progress_snapshots_miles_by_hand`) counts the phone's miles
(distance_mi less hand miles) up to the day's steps at a long stride
(`miles_check_config.steps_per_mile`, 1,300) plus that day's workout miles
from Health or Hound (`miles_workout_mi`: workout_history, never 'manual',
each at most `max_mph` (36) for its minutes, on the person's own day). Every
writer, the phone's direct writes included. What the phone sent stays in
`sent_mi`; sending it again keeps the checked number, and a workout with
miles arriving later puts its day right (`workout_history_miles_recheck` →
`miles_recheck`, under the `hound.miles_recheck` setting). Hand miles (Add
miles, the creator's cap) are never checked. A day cut, or counting more than
`flag_mi` (50), is a row in `miles_flags`: Admin → Overview → Games → Miles
checks (`MilesCheckAdminCard`, `admin_miles_check_overview`,
`admin_miles_decide`: Count it all ('all'), Steps only ('steps') or back to
automatic, kept as `progress_snapshots.miles_rule`; `admin_set_miles_check`:
the switch and the three numbers). Tests run with it off (`_helpers.sql`);
379 turns it on. Still open: steps themselves come from the phone (150,000 a
day at most), so a big day of steps is the next thing to watch.

Workout-miles challenges aren't checked (0527; Steve, Dec 30 2026: 0526 cut
enerJeanne's December 100 Mile Target days to 0 with "0 steps"): a miles
Distance or Tag, a Journey or a workout Hunt that doesn't count every mile
(`distance_source` 'all') takes its miles from the phone's Health workouts and
saves steps 0 (deviceSync.ts), and `workout_history` has only what synced
since someone joined, so nothing explained them (`miles_check_applies`). A
day with no steps on file is never cut either: it counts what was sent and is
listed as 'nosteps' for Admin to decide.

Two rules for any check that changes people's numbers (Steve: "How do we
avoid this in the future"): missing data (no steps, no workouts on file) is
flagged, never read as 0 or as fake; and before its migration Steve gets a
read-only query listing everyone it would change (0527's is
/mnt/project-files/fake-miles/0527-preview.sql), run in production first.

App in review (0526; Steve: "an option for 'App in review whether iOS /
Android' ... the two major test accounts have full access and then when app
is approved, I can turn one flag off again"): reviewer accounts
(`review_accounts`, one store each, picked with Apple / Google on a marked
row of Admin → Status → Test accounts) are test accounts except while their
store's switch is on (`review_mode`, `admin_set_review_mode`): on unmarks
them, so they can join Globals; off marks them again, which takes them out of
running Globals (`review_apply` over `admin_set_test_account`). Their miles
go through the miles check like anyone's. 0526 adds applereview@ and googlereview@houndchallenge.net as they are, each
store's switch on when its account wasn't marked a test account, so running it
changes no one's access.

## Time in Hound

How long people spend in Hound, and where (0310, Steve, Dec 2026): the
phone times each visit, from Hound coming to the front to it going to the
background (`usage/timeInApp.ts`, `useTimeInApp` in RootNavigator), and
splits its seconds by area: Main's tab (Today, Challenges, Clubs, Friends,
You; `noteTab` in MainScreen) or the screen opened over it, by its route
name (`noteRoute`, the root navigator's focused route). Under 3 s dropped,
over 30 min capped. Visits are kept on the phone per account and sent in a
batch the next time Hound comes to the front (`record_app_visits`, each
taken once by its id) into `app_visits` (90 days) and `app_time_days` (a
person's day, kept). Admin → Overview → Status → Time in Hound
(`admin_time_in_app_overview`) and a person's page
(`admin_time_in_app_person`). A new screen shows up by its route name.
Admin → Engagement's "Opened the app" (0445) counts these visits, the daily
bonus for days before them, and `profiles.last_active_at`'s day, since a
visit only reaches the server on the next open and last_active_at is written
the moment Hound comes to the front (`engagement_opens`). Tap Today, Last 7
days or Last 30 days for who it counted (`admin_engagement_people`, latest
open first; Steve, Dec 2026: "I would like to truly validate numbers against
usernames"). The User directory's Last 24 h is a rolling 24 hours, so it's
always more than Today.
The privacy policy says so (site/privacy.html, "How you use the app").

## Emails: fewer, to people who'll read them

The email cutback (0437; Steve, Dec 2026, looking at Resend's log: "Need to
figure out how to stop emails for folks who have not logged in over time. We
are wasting capacity and threshold"; "build the email cutback"). The three
daily emails (`send-login-reminders`' 9 PM "Hound hasn't seen you today",
`send-stale-data-alerts`' 6 PM and `send-daily-standings`' 8 PM alerts) went to
everyone with email on (the default) however long since they'd opened Hound,
and alongside the push. Each now asks `email_plan(kind, users, push_reach)` who
to email (each function's own copy of `planEmails`; without 0437 it sends as
before): nobody a push reaches (push first), nobody quiet past
`email_config.active_days` (7; `profiles.last_active_at`), where the 9 PM one
becomes a weekly "Hound misses you" for `winback_weeks` (4) and then nothing
(opening Hound puts them back), no test accounts, no blocked address, and only
while today's emails are under `daily_cap` less `reserve` (100 / 20, Resend's
free plan; `monthly_cap` 3,000; UTC days), the most recently active first. A
kind can be switched off (`kinds`). Emails someone asked for (invites to
Hound, challenge invites, friend requests, team invites) are never capped,
only skipped for a blocked address, through `email_note`, which also counts
them. Every decision is logged (`email_log`, 90 days). Blocked addresses
(`email_suppressions`: bounced, or marked as spam) come from Resend's webhook,
the `resend-webhook` Edge Function (deploy with `--no-verify-jwt`; Resend →
Webhooks → the function's address with email.bounced and email.complained, its
signing secret as `RESEND_WEBHOOK_SECRET`; the Svix signature is checked, a
soft bounce ignored, `email_suppress`). Apple's private relay addresses
(`@privaterelay.appleid.com`) bounced until houndchallenge.net and
send.houndchallenge.net were registered in Apple Developer → Sign in with
Apple for Email Communication (Steve did, Dec 2026, with reminders@, invites@
and alerts@); a new sending domain or subdomain needs adding there too. Admin
→ Overview → Status → Emails (`EmailAdminCard`, `admin_email_overview`,
`admin_set_email_config`, `admin_email_unsuppress`, '*relay' allows every
Apple relay address again): today and the month against the limits, by kind,
what the rules held back this week, the rules, and the blocked addresses with
Allow. A new email Hound sends goes through `email_plan` (a daily one) or
`email_note` (one someone asked for). Supabase Auth's sign-in emails aren't
counted.

## Ideas for Hound: asking people what to build

Ideas for Hound (0438; Steve, Dec 2026: "I want to create a mechanism to ask for
feedback on what features or capabilities the users would like to see within
hound"; Id1-Id6 on the design canvas, "Build both"; `src/ideas/`). Today stays
uncluttered: nothing of it shows there except the once-a-month question and the
one-time "Your idea shipped!" card.

- The board (`IdeasScreen`, route `Ideas`): Hound tab → App → Ideas for Hound,
  and "Got an idea for this game?" on every game's How to play card
  (`HowToPlayCard`, the game picked for you, `note_idea('howto_bulb')`). Most
  wanted / Newest / Shipped (`ideas_board`), one heart per idea per person
  (`idea_vote`), five labels (New, Thinking about it, Planned, Building,
  Shipped), and Yours: your own ideas, "Waiting for Steve" until approved.
  Tap an idea for its label as a track, Steve's reply and who wants it
  (friends first by first name).
- Suggest: one box (280) and a chip (A game, Move, Fasting, Friends & clubs,
  Your hound, Something's broken), with look-alikes under it as you type
  (`idea_similar`) so people heart one instead of adding a copy
  (`idea_submit`: the chat filter `social_clean`, `idea_config.per_day` a day,
  your own heart on it). "Something's broken" is a bug for Steve (status 'bug'),
  never on the board.
- Nothing reaches the board until an admin approves it. Admin → Publish → Ideas
  (`IdeasAdminCard part="publish"`, `admin_idea_set`): approve, merge into an
  idea on the board (its hearts move over), reply in a line, keep it off the
  board, set each idea's label; Shipped (`idea_ship`) pays the suggester
  `idea_config.ship_bones` (250), puts "Your idea shipped!" on their Today once
  (`idea_moments`, `ideas_today`) and pushes everyone who hearted it
  (`idea_push`, News and challenge invites' switch; data type 'ideas' opens the
  board on that idea). The monthly question (`admin_idea_question`: 2-4
  answers, 30 days, a new one ends the old): a card under Your day
  (`IdeasToday`), one tap shows everyone's answers, ✕ hides it on the phone,
  never in a new account's first day.
- Admin → Overview → Status → Ideas for Hound (`admin_ideas_overview`): ideas,
  hearts and answers this week, what's most wanted split by who's asking (all,
  active this week, new this month), the taps (`note_idea`), Bones paid.

## 2026 in Hound

The year recap (0453; Steve, Dec 2026: "how can we make sure everyone sees it
... even if folks dont have 'week in review' enabled"; "I love the mockups and
plan, let's do it"; Rc1-Rc7 on the design canvas; `src/yearRecap/`). Shown to
everyone, not tied to Week in review. `year_recap_config` (Admin's) holds the
dates: a pop-up once, on the first open from `pop_from` to `pop_to` (Dec 26 to
Jan 1), in the yard and in Classic (`YearRecapPopup`, through Today's
`takePopup`, so it's that open's one pop-up; never on the quiet first day, never
for an account under `min_days` (7) old); then, until `show_until` (Jan 7), a
wrapped gift by the doghouse in the yard (`gift` in yardWorld.ts, `GIFT_AT`, and
on Yard2D's front lawn; no label, a glow until the recap's been opened; Admin's
yard card counts `tap_gift`) and a small card under Your day in Classic
(`YearRecapCard`, its ✕ hides it for good). `preview` lets admins and test
accounts see it all early.

The recap (`YearRecapScreen`, route `YearRecap` with `from`) is four tap-through
pages: You moved (steps, Move points, miles on foot, active days, the months, the
best day, the top workout, walks recorded in Hound), You played (games, medals
from `global_final_places`, the favourite game, Fetch Trail, friends and who you
passed), You and <hound> (fasting, never for anyone who told Fasting they're
under 16; the hound's level and badges; everyone on Hound together, test
accounts out) and Your card (pick 4 stats, ShareCard's 'year' kind, share or
save; the site link with `?c=year-recap`). The server works it out once a day a
person (`year_recap_build`, cached in `year_recaps`; `year_recap_together` in
`year_recap_totals`) and serves it through `my_year_recap`; an account from this
year's last weeks gets "Your first N weeks". `year_recap_state` says what Today
shows. One push on `push_on` (Dec 27, `year_recap_push_due`, pg_cron
`hound-year-recap`, `send-board-push`, kind 'year_recap' in `daily_push_log`,
News and challenge invites' switch, their 11 AM to 8 PM) to people who haven't
opened Hound since the pop-up began; a tap opens the recap. `note_year_recap`
counts the pop-up, Later, each way in, pages, shares, saves and hides. Admin →
Overview → Status → 2026 in Hound (`admin_year_recap_overview`,
`admin_set_year_recap_config`, Show it to me again: `admin_year_recap_reset_me`).
The numbers from Health (0476; Steve, Dec 2026: his Chicago Marathon lost to a
day of digging): Hound kept each day's steps as they were at the last open, and
workouts synced after their first days kept their own steps on top, so the
phone sends Health's full day of steps for the year and the steps during each
of the year's workouts (`yearRecap/healthSync.ts`, `year_recap_health_need` /
`year_recap_health_put`, once a day from Today while the recap is on and as it
opens), kept apart in `year_recap_health_days` / `_workouts`. Only the recap
reads them (`year_recap_day_steps`: the higher of Hound's and Health's): a
workout's Health steps come off its points, and one wholly inside a longer one
of the same activity counts once. Nothing else changes: `daily_step_totals`,
Move points, challenges, leagues and Bones keep their numbers. Health's steps
go back to the day the person joined (`year_recap_config.steps_from_join`; off,
the whole year).
The recap counts through yesterday (Steve, Dec 2026: a card shared on the 26th
and an open on the 29th disagreed with nothing saying why): the app asks
`my_year_recap` for yesterday, so a day is never half counted, and each page
and the card say "Through Dec 25" (`throughText`; "All of 2026" once Dec 31 is
in).
The card's picture (0477; Steve, Dec 2026: "Can we add options to share, maybe the
2D Hound, the 3D Hound, and a picture of our Yard (2D/3D)"; SP1-SP4 on the design
canvas): a Picture row on Your card, in his order Yard 3D, Yard, <hound>, <hound>
3D, starting on the one that matches the person's Today (the yard as they see it,
else the hound). The yard shows only their own things (Steve: "I like the yard
picture showing only individual things"): house, garden, trophies, bowl and hound,
by day; never the Move Board's place, a friend's dog or their pawprints, the
rivalry flag, a Global, the gift or labels. The 2D yard is the Kennel's
`YardScene` drawn into the card (ShareCard's `hero`). react-native-view-shot can't
see a GL view, so the 3D ones are drawn once out of sight and saved with expo-gl's
`takeSnapshotAsync` (`yearRecap/YardStill3D.tsx`, a lazy require behind `HAS_3D`;
`CAMS` frames the yard and the hound), then shown as an image; a phone that can't
(no context in 8 s, or an error) just doesn't offer them. Each share notes its
picture (`note_year_recap('pic_<kind>')`, `year_recap_views.pictures`), on
Admin's 2026 in Hound card.
For 2027, move the config's year and dates on.

## One Hound streak

The Hound streak (0458; Steve, Dec 2026: "I like what is mocked up, including a
turn in any game. Retire goal and login streak, and migrate it to new Hound
streak. Have to explain what a freeze is ... every 7 days to start and
admin-configurable ... 50,000 move points"; HS1-HS7 on the design canvas;
`src/houndStreak/`). One streak for the whole app: a day counts with any one of
`hound_streak_config.move_floor` (2,000) Move points (`move_board_totals`), a
fast finished (12:12 or longer), or a play in any game (a trigger on each game's
play table, `hound_streak_on_play`: a new game's play table gets the trigger
too). Opening the app or feeding the hound doesn't count. Days are marked in
`hound_streak_days` and settled day by day (`hound_streak_settle`, as
`hound_streak_state` is read): a miss uses a freeze by itself, else the streak
breaks. Freezes are earned, never bought (the welcome and the sheet say how, from Admin's numbers, as every streak line does): one every `freeze_days` (7) days kept
and one every `freeze_move` (50,000) Move points, up to `freeze_max` (2).
Stops (`stops`, then every `stop_every` days) pay Bones once each, with a moment
over Today. It replaces the goal streak (0099) and the login streak (0070): their
streak Bones are retired (the 7th goal day and the 7th bonus day pay the plain
amount), the goal card and the daily bonus no longer show a streak, and Streak
Shields can't be bought. At the start each person's streak counts back from
their history (`backfill_days`, 90) and takes the longer of that, a live goal
streak and a live login streak; shields become freezes (`hound_streak_start`).
On screen: a paw-in-a-flame part of the top bar's chip (Lv | Bones | streak;
orange from `risk_hour` while today isn't kept), opening the sheet
(`HoundStreakSheet`: the week, what keeps today, the freezes and "What's a
freeze?"); from `risk_hour`, if not kept, the action under the yard and a row
in Classic's Needs you. Nothing new on Today. One push at `push_hour` (7 PM) for
streaks of 3+ (`hound_streak_tick`, pg_cron `hound-streak`, not on a day a pair
streak's push went; Settings → Notifications → Hound streak,
`profiles.alert_hound_streak_push_enabled`; data type 'hound_streak' opens Today
with the sheet). Fasting, pair and Sniff streaks stay their own. Admin →
Overview → Status → Hound streak (`admin_hound_streak_overview`,
`admin_set_hound_streak_config`). Not built yet: the hound streak tag from 30
days and a share card.

## Pair streaks

Two friends, a goal each hits every day, and a streak that only grows on a day
both do (0439; the research doc's first retention idea, Back1-Back2 on the design
canvas, Steve: "Build both"; `src/pairs/`). The goal is each person's own Move
goal (the step goal, steps + Move points, so a walker and a runner pair fairly),
one number of Move points, or both finishing a fast on plan. A day is each
person's own calendar day (`move_board_totals`, `goals`, `fasts.local_day`) and
settles once it's over for both (`pair_settle`, as `pair_state` is read and by
pg_cron `hound-pair-streaks` at :12 and :42): both did it (it grows), a miss
covered by that person's freeze (`pair_config.freezes_week`, 1 a week each; it
holds), or a miss (back to 0). Today counts as soon as both are done. Bones for
both at 7, 30 and 100 days (`pair_config.bones`), once a pair.

- Start one: Together → Friends → Pair streaks (`PairStreaksScreen`, route
  `PairStreaks`): pick a friend (friends only) and a goal, Ask (`pair_invite`, a
  push to them); up to `max_pairs` (5) at once, one pair between two people.
  The ask is a row in Needs you on Today (Pair up; hold for Not now) and on the
  screen (`pair_respond`). Each pair's card: both rings, the streak and best,
  "Sam's done. Your turn: 2,200 to go", Record a walk, message them, the freezes
  left and the next Bones, End (`pair_end`).
- On Today only once you're in one: a section under Your day (`PairToday`,
  closed by default like Rivalry and Training, `OpenKey` 'pair'; closed it's one
  line and a red count when a friend is done and you aren't).
- Pushes (`pair_tick` → `pair_push`, `send-board-push`, Settings' friend pushes
  switch, `daily_push_log` kinds 'pair_turn' / 'pair_risk', once a person a day,
  9 AM to 9 PM their time): "Sam's done. Your turn 🔥" and, from 7 PM, "Your
  12-day streak with Sam ends tonight" (streaks of 3+). Data type 'pair' opens
  Pair streaks.
- Admin → Overview → Fitness → Pair streaks (`admin_pairs_overview`,
  `admin_set_pair_config`): pairs, people, asked / yes / no / ended, goals,
  streak lengths, days both did it, frozen, broken, Bones, pushes sent and
  opened, and the switches and numbers.
- Fair match (0452; Steve, Dec 2026, from the competitor brief: "I like the
  Fair match in Pair streaks"; FM1-FM3 on the design canvas; he picked
  "Consistency, Move points tie-break" over Strava's within-30% alone): a pair
  streak breaks on whoever misses, so the best match is the friend who hit their
  own goal on as many of the last 7 finished days as you (`pair_match_stats`:
  each person's own days, `move_board_totals` against their step goal), the
  closer average Move points breaking ties ("close" within 30%). `pair_matches`
  ranks every friend; the top 3 not paired, moved this week and within 2 goal
  days are matches (never a test account). Pair streaks shows "Good match for
  you" over Start one (Pair with, Next match), the friend list has Closest
  matches first and each friend's week as 7 dots (`WeekDots`), and "the same
  number" offers the highest 500 both passed on 4 of 7 days
  (`pair_match_number`). An ask from a match is `pair_streaks.matched`
  (`pair_invite`'s `p_matched`, sent only when true), and its push, Needs you
  and the invite card say why (`pair_json`'s `match`, `matchLine`). Nothing on
  Today. Taps through `note_pair_match`; Admin's Pair streaks card has a Fair
  match part (`admin_pair_matches_overview`: who saw one, asks and yeses from a
  match against the rest, best streaks).

## Pacts

A pact is a badge window counted from the streaks Hound already keeps (0519;
Steve, Dec 2026, from the competitor brief: "I like the pact streak. I think it
should be 7 days, entire month, etc. Make it for new Year's but open enough to be
used for any pact"; NY1-NY6 on the design canvas, "Any 7 in a row in January").
A pact is a row, not code: `pacts` (name, line, first and last day, `ask_from`,
the day-before push, a switch each) and `pact_stops` (a badge from
`achievements` and how many days in a row, or null for every day). The New Year
pact (`newyear2027`, Jan 1-31, asking from Dec 28, the push Dec 31 at 11 AM) is
the first: `pact_ny27_7` and `pact_ny27_all`, 0 Bones. Another pact is a new row
and its badges. No new streak and nothing on Today:
- A day counts from your own Hound streak (`hound_streak_kept`; a freeze row is
  held) or any pair streak you're in (`pair_days`, today live once both are
  done), each on the person's own day. Days in a row: a freeze holds the count,
  a miss starts it over. Every day: from the first day, or the day you joined
  Hound if later, as long as that leaves at least the shortest stop's days; a
  miss ends it, a freeze holds it (`pact_walk`, `pact_progress`).
- Awarded as it's read (`pact_state`, from the Hound streak sheet and Pair
  streaks) and by `pact_claim`, which `checkAchievements` calls so a badge is the
  usual Achievement toast; `pact_awards` keeps how (solo or pair). Test accounts
  earn none.
- On screen (`pacts/PactCard.tsx`): the two badges, seven paws a row (your
  streak and each pair) and the whole pact as a bar; on the streak sheet "Make a
  pact with a friend" opens Pair streaks, where the ask says "Make a pact" and
  its push "wants to make a New Year pact with you" during the ask window
  (0519's `pair_invite`).
- The push the day before (`pact_push_due`, pg_cron `hound-pacts`,
  `daily_push_log` kind 'pact', News and challenge invites' switch, opened Hound
  in 14 days): with a pair it names the friend and opens Pair streaks, else the
  streak sheet.
- Admin → Overview → Status → Hound streak → Pacts (`admin_pact_overview`,
  `admin_set_pact`). Later: friends naming their own pacts, and making pacts
  from Admin (a row and its achievements for now, in the SQL Editor).

## Weekly leagues

The Move board in leagues (0440; Steve, Dec 2026: "start to build leagues";
Back3-Back4 on the design canvas; `src/leagues/`): about 30 people a league
(`league_config.size`), Monday to Sunday, scored on Move points (steps + Move
points, `move_board_totals`, each person's own days). Five tiers, Bronze,
Silver, Gold, Platinum, Diamond (`league_tier_name`, `TIERS` in
`leaguesApi.ts`: change them together); everyone starts in Bronze. You join a
league the first time Hound sees you in a week (`league_state`, or
`league_tick` for anyone who moved lately): the first league of your tier with
room, else a new one (`league_place`). A week settles on Monday at 12:00 UTC
(`league_due`, `league_settle`): the top `up` (5) move up, the bottom `down`
(5) and anyone with no Move points all week move down, never more than a third
of a small league each way (`league_up_n` / `league_down_n`); Bones for moving
up (`bones_up`, 150) and the top 3 (`bones_place`). Off until Admin turns it
on (`league_config.enabled`).

- The League screen (`LeagueScreen`, route `League`): the tier and the week,
  the five tiers, the Move points to move up (or stay, or pass the next one),
  the people with the moving-up and moving-down lines, How it works, your last
  weeks, Record a walk pinned. From Today's Move board section (a row inside,
  and "🥇 Gold · 6th" on its closed line; `MoveBoardToday`'s `league`) and Move
  rank's row. Only where the Move board check-in is on does Today show it.
- Last week's result is a moment once (`LeagueMomentModal`, as Today's one
  pop-up an open, or at the top of the League screen; `league_seen`, Share).
  Moving down is gentle.
- Pushes through `board_push` (the Move board & Fetch Trail switch, 9 AM to
  8 PM): 'league_line' on Sunday from `line_hour` (14) when one or two places
  below moving up, or in the drop zone one or two from safety; 'league_result'
  after it settles, for moving up or the top 3 (`league_members.pushed_at`).
  Data type 'league' opens the League screen. pg_cron `hound-leagues` at :17
  and :47.
- Admin → Overview → Fitness → Weekly leagues (`admin_league_overview`,
  `admin_set_league_config`; opens through `note_league`).
- The ladder (0523; Steve, Dec 2026: "At this rate, I will max out in 2 more
  weeks"; LG1-LG4 on the design canvas, "Build is as designed"): each tier's
  own up and down shares and Bones (`league_tiers`; Diamond's Bones are the
  champion's), under `league_config.up` / `down` as the most. A tier opens
  once `open_min` (6) have earned it (`league_tier_open`): until then they
  stay where they are with the Bones (`league_members.held`) and all move up
  the week it opens. 1st in Diamond on Sunday is the champion (a crown on the
  rows that week, `champion`), and the League screen's champion card counts
  weeks in Diamond. Moon seasons (`league_seasons`, Hound's own names, each
  ending with the league week that holds a full moon; the first starts Jan 4
  2027): at a season's end everyone goes `season_drop` (2) tiers back
  (`league_next_tier`; 4 is everyone to Bronze), the best tier reached is a
  badge (`league_season_results`, `season_bones`), shown once as a moment and
  under Your seasons on the League screen (`leagues/LeagueSeason.tsx`). Admin's
  card has the ladder and the seasons (`admin_league_ladder`,
  `admin_set_league_tier`, `admin_save_league_season`). Tests that expect
  every tier open set `open_min = 0, seasons_on = false`.
- A week settles at 12:00 UTC Monday, after people are already in the next
  week's leagues (placed at their midnight), so settling moves each mover's
  next-week row onto the tier they earned (0450, `league_move`; Week 51's
  first rollover left everyone in Bronze). An admin taps a tier on the League
  screen to see every league of it this week (0451, `admin_league_tier`).

## Asking for notifications

A push only reaches a phone that said yes (Dec 2026: 64 of 195 people had
never been asked). Hound asks in the welcome wizard, on Today's card
(PushAskCard, 4. below) and, since 0358 (Steve: "build the push ask"),
right after a moment a push would follow up on: a Fetch Trail run, joining
a challenge (`joinGlobalChallenge`, `joinByCode`, an accepted invite, a
club's game) and finishing Play your turns. Anywhere calls
`offerPushAsk(place, ASK_COPY...)` (`notifications/pushAsk.ts`) and
`PushAskHost` (in RootNavigator) shows your hound and the moment's lines
with Turn on / Not now, only while the phone has never been asked, once a
place, 20 hours apart at least (Today's Not now included), never over the
welcome wizard, and not after 4 Not nows. The lines promise only what
Hound's pushes do (turns, standings, results, friends): a new push
(someone passed you, beat your score) can change them. A new moment is a
place in `note_push_ask`'s list and `PLACE_LABEL`. Admin → Overview →
Status → Asking for notifications (`admin_push_ask_overview`: who pushes
reach now, and each place's shown / Turn on / yes / no / Not now).

## Daily reasons to open Hound

From the engagement review (Steve, Dec 2026: "After downloads, I need more
reasons for folks to log in every day"; "Build both and give me the option
to enable their use on the admin screen, under the publish tab"; mock-ups
Daily1-4 and Trail1-3 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). 0359;
every part off until Admin → Publish → Daily reasons to open Hound turns it
on (`daily_reasons_config`, `admin_set_daily_reasons`), numbers on Admin →
Overview → Status → Daily reasons to open Hound
(`admin_daily_reasons_overview`).

- The Move board check-in (`home/MoveBoardCard.tsx`, `rank/moveBoardApi.ts`):
  each morning, at the very top of Today until collected, yesterday's place on the
  Move board (steps + Move points, `move_rank_totals`), the people beside
  you and Collect (`move_checkin_claim`: the daily bonus through
  `claim_daily_bonus`, so one streak, plus Bones for the place: top 3, top
  10, anyone who moved, Admin's numbers). While it's on Today doesn't
  claim the daily bonus on open; it waits for Collect. Then, in the same
  spot (see Today screen layout), today's board (`move_checkin_state`'s `today`): your place, who
  passed you, the Move points to pass the next one (a friend first) as
  minutes of walking (`board_walk`, 100 a minute), and the people around
  you (two above and one below today, one either side yesterday, in the
  board's own order with you first among a tie, so people level with you
  still show: 0361, Steve, Dec 2026: "Is move Board only going to show 2
  users?"). The Move rank screen adds the gap and tomorrow's Bones. Its What's
  new tour is `board-2026-12`.
- Small boards show the place, not the count (Steve, Dec 2026: "doesn't show
  the number of users if it's less than 50. Maybe just the place"; he picked
  "Place + gap to next"): under `BOARD_COUNT_FROM` (50) people Today says "2nd"
  with the Move points to the next place under it ("341 to 1st"; in 1st "Up by
  120", "Tied for 1st", or "Leading" alone), from 50 "2nd of 64"
  (`rank/boardPlace.ts`, read by the yard's LED board, `drawScore` in
  ledBoard.ts, the 2D yard, the yard's action and Classic's card). The Move
  rank screen (no "of N on Hound", head counts or country sizes), Today's Move
  rank tile and the 10 AM push ("Yesterday: 2nd", 0498) do the same (Steve:
  "hide the count there as well").
- Who passed whom: a trigger on `daily_step_totals` keeps each person's
  total for the day (`move_board_totals`) and, as it rises, records whom it
  passed (`board_passes`; a day's first sync passes no one); one on Fetch
  Trail's `fetch_runs` does the same for the day's best score. Only a
  friend's pass, or while you're in the top 10.
- Pushes (`board_push` → the `send-board-push` Edge Function; Admin's
  three push switches): "Sam passed you on the Move board", 10 AM
  "Yesterday: 4th of 38 · your Bones are waiting" to anyone who moved and
  hasn't opened Hound (`move_board_morning`, pg_cron every 30 minutes), and
  "Maya just beat your 4,210" on Fetch Trail. At most one of each a person a
  day (`daily_push_log`, which also keeps the opens:
  `note_board_push_open`), 9 AM to 8 PM their time, never to test accounts,
  and each person's Settings → Notifications → Move board & Fetch Trail
  (`profiles.alert_board_push_enabled`). A tap opens Today or Fetch Trail.
- Fetch Trail's score to beat (`fetch_target`): over the trail before a run
  (right of the ? button, "TARGET" over the name, the line under it on two
  lines if need be, and the "Tap Start" message hidden while it shows: Steve,
  Dec 2026, "I can't finish reading it"), the person just above your best today (before a first run, the last of
  today's top 10), and after a run "You're 2nd now · past Maya by 190". With
  the trail push on, the push ask after a run promises it.

## Where people are

Countries (0350, Steve, Dec 2026: "I'm going to get ready to market this
worldwide ... folks in India or Europe or even Canada"), from the phone,
no GPS: `profiles.time_zone` (sent on every open, by name, so
America/Toronto is Canada and America/New_York the US) and
`profiles.region` (the phone's region setting, "en-CA" → CA,
`phoneRegion()` in `auth/launchReport.ts` through `note_region`, its own
call so a server without it can't spoil the launch update).
`country_of(time_zone, region)` reads the zone first (`tz_countries`,
from the tz database's zone.tab and its old aliases like Asia/Calcutta and
US/Eastern), the region when the zone says nothing (UTC). Admin →
Overview → Status → Where people are (`admin_where_overview`: people,
active and new this week by country, the top time zones with the time
there now, phones set up in one country and now in another), test
accounts left out. The privacy policy says so. Stores report installs by
country themselves (App Store Connect → Analytics, Play Console →
Statistics), and the website's campaign links (`site/store-links.js`)
split them by channel.

Regional, the first batch (0351, Steve, Dec 2026: "build it as drawn";
mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the regional row; the
ideas are the doc claude.ai/artifact/LVgpiNqreyzHr7vw1koiU9):
- A Global for some countries: Create → Global → Who sees it
  (`regional/AudiencePicker.tsx`: Everyone, countries, or a region that
  adds its countries, with how many people that reaches;
  `challenges.audience_countries`, `admin_set_challenge_audience`). Only
  those people see it in Join (`list_global_challenges`, first under
  "🇮🇳 For India"), Try this and new users' first games
  (`auto_join_candidates`), and a trigger lets only them join (admins too).
  Join's cards say how many are playing in your country (`local_count`).
  It opens at their midnight (0376, `challenge_align_to_audience`, run by
  `admin_set_challenge_audience`; Steve, Dec 2026: "Can India's day start
  at their midnight instead?"): until it opens, starts_at is the first
  midnight of its first day in their time zones and ends_at the last
  midnight after its last day, joining closing as many days in; Everyone
  puts it back on the creator's midnight. Each player's day was already
  their own date (start_day, 0085), so only day 1 opened late before.
- Your country on the boards: a challenge's board gets a "🇨🇦 Canada" tab
  beside Everyone once 5 of its players are in your country
  (`challenge_country_board`), with your worldwide place under it; prizes
  stay worldwide. Today's Move rank reads "#3 in 🇮🇳 India" and "812th
  worldwide" from 5 people in your country (`my_move_rank_country`).
- Holidays by country: a theme run's audience and "+ anyone who turns it
  on" (`holiday_theme_runs.audience_countries` / `opt_in`, Admin → Holiday
  themes); `get_holiday_theme` shows a run to its countries and to anyone
  who turned it on (Customize Today under Holiday decorations,
  `holiday_opt_in_offers`, `set_holiday_opt_in`, `reloadHolidayTheme`).
- Kilometres: `units/distance.ts` (the phone's region sets the default:
  miles for the US and a few others, km elsewhere; Settings → Appearance →
  Distance),
  every distance shown through it; stored in miles as before;
  `profiles.distance_unit` for Admin.
Admin → Where people are adds km vs miles, the Globals for some
countries and holiday opt-ins (`admin_regional_overview`).

## Step sync

Steps reach every running challenge through `syncAllChallenges`
(`challenges/appSync.ts`): first Health's recent workouts into
`workout_history` (`recordWorkoutHistory`; Steve, Dec 2026: "Why isn't my
Hound syncing with Apple Health yet? Cycling is missing": only Today sent
them, so a ride after the last visit to Today never reached Move, and a
Move points challenge's day counts them as its steps arrive), then the
phone's daily steps into `progress_snapshots` for each challenge, plus
today's total into `daily_step_totals`. Move runs it when it opens and
reads again when it's done; the background sync sends the workouts too.
What Health handed over and the server's answer are kept on the phone
(`workouts/workoutSyncLog.ts`) and shown on You → Health data
(`WorkoutSyncCard`: by app, sent, the refusal, Sync workouts now). Apple
Health never says an app can't read workouts, it hands over only the
app's own: after 1.3.0 asked to save workouts on its own, Workouts left
Steve's read list (Dec 2026). Every iPhone request for saving now asks for
`READ_TYPES` too, and when Health returns only Hound's own, Move and the
card say so with Ask Apple Health again (`requestWorkoutAccess`). Main runs it (`useAppSync`) when Hound opens, every
time it comes back to the front (whatever tab or screen is showing; Main
draws only the current tab, so Today can't be relied on) and every 10
minutes while it's open; Today calls it too and waits for it before
reading the boards. One at a time, at most once a minute, and never with
the sample provider on a phone. Screens that show steps listen with
`onAppSynced` and read again (Today, the Challenges tab, a challenge's
page). With Hound closed, `background/backgroundSync.ts` does the same
when the phone allows.

Android reads (Dec 2026; Steve: "I have the hardest times getting syncs from
there"): a range's days are one Health Connect call a kind
(`aggregateGroupByPeriod` in `dayTotalsBack`, androidProvider.ts), never a call
a day: Health Connect limits an app's calls a period and a day, and three a day
on every sync ran a long challenge into the limit, read as 0. A refused steps
read throws, as on iPhone, so the day isn't saved as 0; a range past Health
Connect's 30 days is asked again for the last 30. Background reads need
READ_HEALTH_DATA_IN_BACKGROUND (and READ_HEALTH_DATA_HISTORY for older than 30
days): in app.json for the build after 1.4.0 (`HAS_HEALTH_BACKGROUND`, 1.4.1 or
later), asked with the rest on connecting and once after a sync for anyone
connected before (`backgroundAccessCheck` in appSync.ts); without it Android's
background sync never read anything. Both need adding to the Play Console's
Health Connect declaration. What phones' reads and background syncs did is
counted on the phone and sent after each sync (`health/syncLog.ts`,
`note_health_sync`, 0457): Admin → Overview → Status → Health syncs
(`admin_health_sync_overview`). A new Health read whose refusal matters calls
`noteReadFailed`.
The card leads with who needs to reconnect (0485; Steve, Dec 2026: two people
buried among locked phones): `admin_health_sync_people` sorts each person by
their latest state (`health_sync_why` reads the error too, since older apps filed
HealthKit's codes as 'error' and Health Connect's "must be in foreground" as
'no_permission'): no Health decision (code 5) or Steps not allowed, with no good
read since (0475's `steps_at`, an answered ask, a background run that read), is
listed with what to tell them; a locked iPhone and an Android phone refused in
the background are counts; anything else is listed under Other problems.

iPhones saving 0 (0474; Steve, Dec 2026, Dee_Man and 15-33% of iPhones at 0
a day): a step read HealthKit refuses is never saved as 0. `dailyStepTotalsOrNull`
in iosProvider.ts logs it (`noteReadFailed`; `reasonOf` reads HealthKit's code:
5 `not_determined`, 6 `locked`) and `getSnapshot` marks it `stepsReadFailed`,
which every save of today's steps checks; `getDailyStepsSince` throws, as on
Android. A Hound with no answer from Apple Health on Steps (a reinstall, a new
iPhone from a backup: Hound remembered it had asked, Health didn't) is asked
again on open (`health/askAgain.ts`, `needsHealthAsk`: at most once a day, three
times, never on the quiet first day), and the "can't see your steps" banner says
so with Allow (it used to stay quiet whenever the read failed); on an iPad
(`profiles.app_device`, `note_device`) the banner explains an iPad counts no
steps. Yesterday's count is taken by the person's own day
(`daily_step_totals_guard`), so an evening open still fixes yesterday. Admin's
Health syncs card shows the asks and iPhones against iPads
(`admin_health_sync_extra`). iPhone background runs mostly can't read (a locked
phone, code 6), so a day is mostly what the last open saved.

Syncing while Hound is closed (1.4.1, held until Steve says go; 0514; Steve,
Dec 2026: "Yes do the syncing while Hound is closed into 1.4.1"; the research
doc claude.ai/artifact/K1YNQMuy71eTzjDvnefuBh). iPhone: Apple Health wakes
Hound for new steps and workouts (HealthKit background delivery: the
@kingstinct plugin's `background: true` in app.json adds the entitlement;
`background/healthWake.ts`, behind `HAS_HEALTH_WAKE`, iPhone 1.4.1 or later).
The library keeps the types (`configureBackgroundTypes`, from Main once a
launch) and registers its observers natively at launch; `listenForHealthWakes`
(from `defineBackgroundSync`, every start) takes the wake and runs the
background task's own sync (`syncNow` in backgroundSync.ts, one at a time),
skipped with Hound on screen or within 5 minutes of the last; iOS holds steps
to hourly at most and a locked phone still can't be read. Each wake is
`note_health_sync`'s 'bg_wake'. The Apple Watch sends the steps it reads
(`StepSender.swift`, one copy in each of `targets/watch` and
`targets/watch-widget`: the app's refresh and the complications' timeline,
every 10 minutes at most and only when higher) to `watch_steps`, which only
raises: today's `daily_step_totals` (with `steps_at`) and today's saved day in
each running challenge that counts the phone's steps (`watch_steps_kind_ok`,
the server's `usesDeviceSteps`: change them together); it never makes a
challenge day the phone hasn't written. The watch's id and secret moved to the
App Group so the complications can send. Android's background and history
permissions (above) ship in the same build. Admin → Status → Health syncs shows
the wakes and the watch's sends (`admin_health_sync_extra`).

Steps you can trust (0475; Steve, Dec 2026: "when Today loads, mock up a way to
highlight the last time steps or move > 0 was sync'd"; Sync1-6 on the design
canvas; "reminder at 6pm is ok"). `daily_step_totals.steps_at` is when the phone
last sent a count above 0 (`daily_step_totals_a_seen`, first of its triggers,
only the phone's own saves), `prev_steps` / `prev_at` the count before that save
(the same count again is nothing new). Today: `home/StepsArrivedPill.tsx` (under
Your day's rings in Classic, under the glass bar in the yard) says "+3,420 steps
just arrived" for a few seconds after the sync Today's load runs, nothing when
nothing came; after noon with 0 today and steps in the last 3 days it stays
(Check Health / Sync again; on an iPad "Nothing new in Health on this iPad
today", Open Health / Log a workout: an iPad is a phone, Steve's kids type steps
and workouts into Health on theirs). Past 3 days it's HealthZeroBanner's. Boards
(the generic steps board on a challenge's page, while running): "synced 4h ago"
under someone's number once it's `step_fresh_config.board_hours` (3) old, "not
synced today" with nothing today (`challenge_step_freshness`, times only). The 6
PM nudge (send-stale-data-alerts' `sendStaleSteps`, `stale_steps_due`): one push
or email a day, for the challenge ending soonest, when the last steps are
`stale_hours` (5) old, replacing the per-challenge 24-hour alert on a server
with 0475 (`alert_deliveries` kind 'stale_steps'); the 9 PM login reminder skips
anyone nudged that day. Push data type 'steps_nudge' opens Today. Admin → Status
→ Health syncs has its part (`StepFreshAdminSection`, `admin_step_fresh_overview`,
`admin_set_step_fresh_config`).

The live check (0478; Steve, Dec 2026: "validate in real-time connectivity to
pull data" on the welcome page and Move → Health data; HC1-HC6 on the design
canvas): `health/liveCheck.ts` over each provider's `liveReads` (a few small
reads: today's steps, the newest step sample with its app and device, the newest
workouts, heart rate; Android also Health Connect itself and what it allows,
about six calls) and 0475's `my_step_freshness`, drawn by
`health/LiveHealthCheck.tsx` line by line (green fine, amber worth knowing, red
nothing counts until it's fixed, each problem with its one fix). Health data
runs it on every focus, at most once a minute, and again on coming back from
Health; it replaced "Synced just now", which was only the time the screen asked.
The welcome page's Connect Health runs it after Apple's sheet (an iPhone always
reports "authorized"): nothing red carries on by itself after 1.5 s, red stops
there with the fix and "Continue without steps". It only reads: if the phone has
steps Hound doesn't, it sends them through `syncAllChallenges` and looks again.
An iPhone's red never says access was refused (Apple doesn't tell); it says
what was found ("no steps in 7 days, but workouts read"). An iPad's typed-in
steps and workouts are green. Counted in 0457's log (`live_check`, `live_fix`)
and shown on Admin's Health syncs card (`admin_health_check_overview`).

Writes on every open and sync stay cheap (0408, from Steve's Query
Performance export, Dec 2026): an unchanged `profiles.time_zone` isn't
checked, and a new one is checked with `now() at time zone` (never
`pg_timezone_names`, read from disk: it held up every profile write); a step
sync written straight from the phone (trigger depth 1) keeps the day's Move
points (`move_snapshot`), which a workout's change refreshes through
`move_refresh_day`; an unchanged workout resend writes nothing
(`a_workout_history_unchanged`, a BEFORE trigger named to run first); the app
settles a challenge's score only once it has ended. A new trigger on a table
the phone writes all day (`progress_snapshots`, `workout_history`,
`daily_step_totals`, `profiles`) does its cheapest check first and returns
early, and keeps any exception block (a subtransaction a row) off the common
path. Server functions that refresh by a no-op upsert (`move_refresh_day`,
`hand_miles_refresh`) rely on the triggers running, so never skip an
identical row on `progress_snapshots`.
Admin → Overview → Status → Server speed (0409, `ServerSpeedAdminCard`,
`admin_server_speed`) shows it: the app's busiest calls in groups
(`server_speed_defs`: opening, step sync, workout sync, settling scores, the
Clubs tab's badge, the daily bonus, a few screens), each one's average from
pg_stat_statements since its last reset against the saved "before"
(`server_speed_snaps`: Steve's Dec 14 export first; Reset and save as before,
`admin_server_speed_reset`, saves the numbers and resets the counts), and the
Move points check (recent Move points days' saved points against
`move_points_day` now; any that differ are a workout change that didn't
refresh its day). A call worth watching joins `server_speed_defs`.

## Welcome wizard: what you'll use Hound for

The welcome wizard (`src/onboarding/SetupWizardScreen.tsx`) is Connect
Health, About you (name and username, only when missing), "What will you
use Hound for?" (0272), Your first games (Jump in for an older account),
notifications and Meet your hound. A new account answers the uses and its
first games on one page (`StartStep`, the wizard's 'start': the same picker
and three Globals, one button; Dec 2026, "Connected in 30 seconds"); the two
pages stay apart for anyone else. Your first games (0349, Steve, Dec 2026:
the wizard asked to join and then Today said "I'm already in"; mock-up
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the new-user row): the 3
Globals Today's first open would have joined (`auto_join_candidates`,
0222's choice), ticked, with the hound's bubble; keep the ones you like
(`welcome_join_globals`), and Today neither sweeps more in nor shows
"You're in". "Not now" keeps none. Admin → Overview → Status → New users
in Global challenges counts what was kept and unticked, and the tour. Since 0539 (Steve,
Dec 31 2026: "prioritize the Move challenge as the first one new and existing
users see") the page also offers the yard's featured Global (Admin → Publish →
Challenges → In the yard, the first in its order not among the three;
`welcome_offer_global`, `welcome_pick_globals`' `offer`), first, in gold and
never ticked (a Move points year: "You vs you · from 25 min a day", the
smallest goal as time, `goalMoveTime`); ticking it joins with no goal picked,
so its page asks for one; `welcome_offers` keeps it for Admin. The
checkboxes (`src/onboarding/UsesStep.tsx`), five since Dec 2026 (Steve: "I
want a 5 choice list ... Strength can be added with Steps & workouts. The
days-a-week, can be asked much later"; "The onboarding wizard must get users
to Today as FAST as possible"): Steps & workouts (saved as the four boxes it
replaced, `STEPS_GROUP`: steps, workouts, activities, strength, so Your day's
Move ring and Discover read them as before; `pickedFromUses` /
`usesFromPicked` map them both ways), Games with friends, Train for a race
(0404: no page in the wizard, a small "Train for a race · Pick ›" card on Today
until a plan's made or it's closed, `TrainingToday`'s `wantsRace`), Intermittent
fasting and Water, in that order (Steve's). They save in `profiles.hound_uses` and "Set up" sets up
only what needs no question: a step goal if missing, a water goal;
Intermittent fasting puts the Fasting ring in Today's Your day (Fasting asks
the age question on the first open), and Move's strength goal is asked on
Move, later. Breathless minutes left the list (Goals → Count breathless
minutes); a box not on the list stays saved. Settings has the same
checkboxes, and Discover ranks by them (`interestsFromUses` in `myUses.ts`;
K-08's interests folded in). When a new part of Hound ships, think hard
before adding a box (the wizard gets people to Today fast): add it only if
it's a reason people come to Hound, with what ticking it sets up, and its
tried / now numbers in `admin_uses_overview` (Admin → Overview → Status →
What people use Hound for).

## Widgets and the Watch

Phone widgets (`src/widgets/`, iPhone layouts in `ios/layouts.tsx`
through expo-widgets, Android in `android/`): Hound (your hound and
goals; the medium iPhone one and the wide Android one have "Log activity",
`hound://move/log`, which opens Move's Log an activity), Hound steps (Lock
Screen) and, from 1.3.0, Hound fasting (`hound://fasting`: the clock and
bar run from the start time on iPhone; Android shows the hours as of its
last draw, every 30 minutes). The app hands them everything
(`updateWidgets`; fasting from `getMyFasting`). Widget links go through
`useChallengeCodeLinks` (`codeLinks.ts`), which notes each tap
(`note_widget_tap`, 0274). The Apple Watch (`targets/watch`, 0189) has
Today, Fasting (start on your plan or pick one, the clock, End fast),
Log activity (`log_workout`'s limits, Undo for 15 minutes), Water and,
from 1.4.1, Record (below);
`targets/watch-widget` has the complications, Hound fasting among them.
Each watch call is `watch_*` acting as its person (`watch_act_as`). Admin
→ Overview → Status → Apple Watch & widgets has the numbers. Anything
native here needs a new build (a version bump; see "New app builds").
1.3.0 also declares Health Connect's heart rate and resting heart rate,
so Android scores "Other" workouts by heart rate (0280) and counts
Breathless minutes (`HAS_HEART_RATE` in `health/nativeBuild.ts`).

1.3.0 also carries native modules for features that ship later by update
(Steve, Dec 2026), each gated in `health/nativeBuild.ts` so 1.2.0 phones,
which get the same updates, never load them (a lazy `require` inside the
gate, never a top-level import):

- 3D (`HAS_3D`, issue #494): `expo-gl`, `three`, `@react-three/fiber`.
  Pinned on purpose (Dec 2026, found with the 3D check on 1.3.0): three
  stays at 0.186 until Hermes has `FinalizationRegistry` (0.187's WebGL
  renderer needs it and `WeakRef`), and @react-three/fiber's bundled React
  renderer must match React's minor (9.7.0 is built for React 19.2).
  React Three Fiber loads three with `require`, which gets three.cjs: it
  calls `process.emitWarning` (a deprecation notice) before re-exporting
  the ES module, and React Native's `process` has none, so it closed the
  app with "undefined is not a function" (Dec 2026, on 9.8 and on 9.7).
  `src/polyfills/processEmitWarning.ts`, first in index.ts, makes it a
  no-op. Bump them with React, and run Admin → 1.3.0 checks → 3D check's
  three steps after (step 3 loads its parts one at a time and names the
  one that fails).
- Counting reps with the camera (`HAS_POSE`): VisionCamera 5 with its
  frame processors (`react-native-vision-camera-worklets`,
  `react-native-worklets` at Expo's 0.10.1; babel-preset-expo adds the
  plugin), Nitro, and `react-native-fast-tflite` for a pose model
  (MoveNet; a `.tflite` asset, so it can come by update: add `tflite` to
  Metro's `assetExts` then). Counting from the phone's motion needs
  nothing new (`expo-sensors`).
- Starting a walk, run, hike or ride from Hound, saved to Health with its
  route (`HAS_HEALTH_WRITE`): Health Connect's WRITE_EXERCISE,
  WRITE_EXERCISE_ROUTE and WRITE_DISTANCE, and the iPhone's Health, location,
  motion and camera wording. Location already had iPhone background mode
  and Android's foreground service (Pack Activities). Health Connect's
  declaration in the Play Console needs the writes added.

1.4.0 (Steve, Dec 2026: "Let's build 1.4.0"; with 1.4.1's PR app.json says
1.4.1, and 1.3.0 and 1.4.0 are in `scripts/also-publish.txt` until the minimum
version moves):
expo-speech (spoken pace pings, the race plans' coach and the reps coach,
`HAS_SPEECH`), `UIBackgroundModes` audio in app.json's ios.infoPlist (so the
pings sound with the phone locked), expo-screen-capture (no screenshots of a
Bone Pile pile, `HAS_SCREEN_GUARD`), Health Connect's
WRITE_ACTIVE_CALORIES_BURNED (`HAS_CALORIES_WRITE`; the Play Console's Health
Connect declaration needs it added), and the opening screen: the paw H on navy
(`expo-splash-screen` in app.json's plugins, `assets/splash-icon.png`, 440 wide so the paw is about 155 points across; Steve: "the Paw be larger",
#161826), with the paw H home screen icon. Each of these is gated on the
version, so phones on 1.3.0 that get the same updates never touch them.
expo-screen-capture's own manifest asks for Android's photo permissions
(`READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`, for its screenshot listener,
which Hound doesn't use), and Google Play refuses a release that has them
without a Photo and video permissions declaration (Dec 2026, 1.4.0's first
bundle): app.json's `android.blockedPermissions` strips them, with
`READ_MEDIA_VIDEO`. A new library that adds a permission Hound doesn't need
goes there too.

1.4.1 (Steve, Dec 2026: "can my workouts initiated from Hound, show up on my
watch?", built while 1.4.0 was in review; app.json says 1.4.1, and 1.3.0 and
1.4.0 are in `scripts/also-publish.txt`): Record on the Apple Watch, the
watch app only (the phone's JavaScript is the same as 1.4.0's). The second
page of the watch app (`RecordView.swift`): pick Walk, Run, Hike or Ride, with
Auto-pause (each activity's switch, the phone's defaults) and Talk & buzz; the
live workout (`WorkoutRecorder.swift`: an HKWorkoutSession with its live
builder, so the watch's own heart rate and distance, and the GPS into an
HKWorkoutRouteBuilder) with the clock, distance, pace and heart rate, Pause /
Resume and Finish (save or discard); then what it saved. While one is going
the watch shows only it. Auto-pause is the phone's rule (`stopSec` 8 and each
kind's `moveSpeed` mirror `record/autoPause.ts`'s `STOP_MS` and
`MOVE_SPEED`: change them together), done with the session's own pause and
resume, so Health's time leaves the stops out, and the step counter decides too, as on the phone (CMPedometer: 8 steps in 10 s is moving whatever the GPS says, so an indoor walk isn't paused mid-stride; not for rides; the Watch asks for Motion & Fitness the first time); a mile or km is a buzz and
the split said out loud ("Mile 3. Last mile, 9 42. Average, 9 55"), and
"Run paused" / "Run resumed" too. The unit is the region's
(`MILE_REGIONS`). Nothing goes to Hound's server from the watch: the workout
is saved to Health with its route and metadata (`HoundAutoPauses` ...), the
phone reads it like any watch workout, and `appLabel` names it "Hound on
Apple Watch" by its bundle (`.watchkitapp`), which `isHoundApp` treats as
Hound's own (the Health-access warnings). It counts as every watch workout
does (a walk, run or hike's steps, a ride by heart rate). The watch's
Info.plist has `WKBackgroundModes` workout-processing and the location
wording; Health asks to save workouts, routes, distance, energy and heart rate
the first time. Admin → Overview → Fitness → Record & reps: "Recorded on the
Apple Watch (1.4.1)" (`admin_watch_record_overview`, 0515). Each Watch recording is
known by the workout's own metadata (`HoundRecordedOn: watch`, iosProvider's
`workoutApp`; Health names the source plain "Hound"), and the phone copies it
into Your walks & rides with its route read from Health (0516,
`watch_recording_save`, `record/watchRecordings.ts`, `HAS_WATCH_RECORD`; route
read permission asked once, on the first): a session and route only, no
workout, so it counts for nothing itself. Move shows a Hound Watch walk though
it earns 0 (`byHound` in MoveScreen). Of two copies of a walk, run or hike, the
one with a distance counts (0517's `move_dup_of`; Steve, Dec 2026: "it should
count the one that has the distance_mi ... not based on name"; WHOOP's
auto-detected copy of his Watch walk had won as the longer); heart rate still
ranks first, so rated workouts score as before.

Admin → Overview → Status → 1.3.0 checks opens the 3D check (a spinning
cube) and the camera check (frames through a frame processor).

## Hound on the web

app.houndchallenge.net (Steve, Dec 2026: "view Hound stats / challenges, or
the admin screen ... on a web browser"): the same app, built for the web by
Expo (`npx expo export --platform web`; `mobile/vercel.json`, a Vercel
project with Root Directory `mobile` and the production EXPO_PUBLIC_SUPABASE_*
variables). What a phone does with Health, the web never does: a browser
has no Apple Health or Health Connect, so `health/webProvider.ts` shows what
the phone synced (each day's steps from `daily_step_totals`, workouts from
`workout_history`; platform 'mock', so every "never send sample data" guard
holds), and every writer of steps, workouts, heart rate or challenge
progress from Health returns early on it (`WEB` in `web/webReadOnly.ts`:
deviceSync's syncs, `recordWorkoutHistory`, `recordDailyStepTotal` /
`recordYesterdayStepTotal`, `recordBreathless`; `appSync`'s `usable`). A new
writer of Health data checks `WEB` too. Pushes, widgets, the 3D games
(`HAS_3D` is false there) and the camera are the phone's. Google sign-in on
the web is Supabase's redirect (the native picker has no web version; the
session comes back in the address, `detectSessionInUrl` on the web only).
On a computer Hound runs in a phone-width frame of itself
(`web/webFrame.ts`, from index.ts), since its screens size themselves to the
window; a phone's browser runs it directly. React Native's Alert does nothing in a browser, so on the web its
confirmations are the browser's own dialogs (`web/webAlert.ts`, imported
first in index.ts: OK / Cancel for one choice, a numbered prompt for several;
Steve, Dec 2026: Admin's "Add 34 to this challenge" did nothing on the web). Metro takes tslib's ES module on
the web (`metro.config.js`), or the web build fails as it opens.

Staging on the web (Steve, Dec 2026: "I really need a way to modify staging
admin from the web, especially with copy and pasting URLs into admin"): the
same deployment answers at staging.houndchallenge.net (a domain on the same
Vercel project, so no extra deployments), and any address starting with
"staging" talks to the staging database (`lib/serverConfig.ts`, from Vercel's
EXPO_PUBLIC_STAGING_SUPABASE_URL / _PUBLISHABLE_KEY; missing, it shows Hound
isn't configured, never production). Every reader of the server's address goes
through `SUPABASE_URL` / `SUPABASE_KEY` there, never `process.env` directly. It
says STAGING on the tab, a strip over the frame and a pill in the app
(`web/stagingMark.ts`); each address keeps its own sign-in. Google sign-in there
needs the address in staging Supabase's Auth redirect URLs. It runs master's
code, so staging migrations not yet in master have no screens there.

## Offline mode

Offline mode (0271, `src/offline/`, Admin → Overview → Status → Offline
mode, off by default) keeps Hound working with no connection. A blip
must not count (Steve): `network.ts` only calls it offline after the
server hasn't answered three checks over ~10 seconds, and comes back on
the first answer. Actions that can wait (a routine or strength log timed
on the phone, Log a workout, a fast's start and end, water) go through
`runOrQueue` in `outbox.ts`: done now if possible, else kept on the
phone in order and sent through `offline_apply`, which applies each
client id once and answers a rule's refusal as `{error}` (shown on the
strip, kept for Admin). Reads that matter offline go through
`cachedRead` in `cache.ts` (last-known copy, "last updated" on the
strip). Since the second batch the Challenges tab, a challenge's page,
Friends and the Kennel read through it too (your challenges, a
challenge's details, people, board and bots, friends, your hound and its
yard); a challenge's game extras fall back to empty offline (`offlineOr`
in `cache.ts`) instead of failing the page. Once the phone is known to
be offline, `cachedRead` and `offlineOr` don't try the network at all
(each try waited on the sign-in refresh's retries: 10 seconds a screen).
A game card's own read that has a board (the Shootout, the Derby, the
Open) keeps a copy too, and a card's load error says "No connection" in
plain words (`errorText`). A new action that should work offline joins `offline_apply`'s
ops and uses `runOrQueue`. With offline mode on, the "Hound can't reach its
server" screen (MaintenanceGate) lets people in instead of blocking
(planned maintenance still blocks), and sign-in uses the profile kept on
the phone (`auth/userCache.ts`) when it can't read it or refresh the
session; signing out forgets it.

## What's new on Today

Every major change to Today ships with a short guided tour (Steve, Dec
2026: "think of a guided flow that can show new and existing users how to
use this section. The changes we made to onboarding wizard and adding that
guide has been great. Let's do that for any major changes to the Today
screen"). It's the new-user tour's look (`TodayTour`, with a "New on Today"
badge): your hound points at each new part, one at a time, the rest dimmed,
with Skip and Next, once per person (`today_whats_new`,
`my_today_whats_new`, `note_today_whats_new`; 0356). A new tour joins
`WHATS_NEW` in `home/todayGames.ts` with a new id (never reuse one): up to
three steps, each a key of a part of Today that reports where it is
(`tourMark`, or a card's own `onMark` like Your games') and one short line.
A new account never sees What's new (it's for people who knew Today
before): its first tour covers every tour there is. It never shows over the
first tour, You're in, a sheet or a menu, and only one a day, sharing the
day's slot with Today's pop-ups (`whatsNewTurn`, `markWhatsNewShown` in
`home/todayGames.ts` over `home/dailySlot.ts`); a tour waits for its person
however long, nothing expires. The three tab tours (`group: 'tabs'`: the five
tabs, invites, Together) show as one (`tourFor`, `tabMerged`), so a backlog
doesn't take three days. Admin's card for the change counts
it (shown, finished, skipped, covered). The first: `games-2026-12` (Your
games: who you play and the row that scrolls, hold for the menu, the
sheet's Unpin, hide and drag), then `rings-2026-12` (hold a Your day ring
for shortcuts). A tour about Your games waits for two games
(`needsGames`); `FIRST_TOUR_EXTRAS` say which first-tour step they follow
(`after`).

## Today as your hound's yard

A second look for Today (0441; Steve, Dec 2026, the design canvas's Four1-4 and
Yard1-4: "I want to add the Hound's yard with each category there ... less
child-like and more-realistic"; "Only 3D phones get this, no 2D"). Classic (the
sections) stays everyone's default. The yard (`src/yard3d/`: `yardWorld.ts`,
plain three.js behind `Yard3D.tsx`'s lazy require, `TodayYard.tsx` on Today) is
a lawn behind a wooden fence: Your day is a glass bar of rings over the sky, the
Move board an LED scoreboard on the fence (the league's pennant on it), Your
games a hoop on the house (the ball glows with turns waiting), Your hound the
doghouse and your hound in its Kennel look (asleep at night), a friend's dog at
the gate while you're in a pair streak, running shoes on the patio on a training
day; day, evening and night by the phone's clock. More in the yard (Steve, Dec
2026, after staging: "Breathless minutes should be a heart that gets filled on
the yard. Water, should be a water bowl that visually gets filled up and by
clicking it, adds water", "I miss seeing the driveway", "the rivalry flag and
pairs"): a small heart on a stake at the lawn's front left that fills from the
bottom with Breathless minutes, its chip small and dim (tap: Breathless; Steve:
"not everyone is going to use it. Make it present but not obvious"), the steel
water bowl in front of your hound that fills with today's water, its chip over
it (tap adds a glass, no sheet: the camera goes in close on the bowl, a drop falls in, the water rises and the camera comes back, `pour()`, `pouring()`; Steve, Dec 2026: "zoom in to the water going into the bowl"), the driveway under the hoop, a flagpole in your side's colour
during a rivalry (tap: the rivalry; its chip "UGA +420"), and the friend's dog by
the doghouse for a pair streak or a pair ask (with more than one, the longest streak), and running shoes on the driveway
every day of a race plan (Steve: "I like the training mockup of running shoes on
the driveway"; its chip "✓ Long run 4 mi" or "Rest · next ...", tap: the plan).
So under the yard there's no Breathless, Water, Pair streaks, Rivalry or Training
section (only Training's ask to pick a race, `inYard`); those are Classic's.
Each ring in the glass bar opens where it's done in one tap (Steps the Goals
sheet, Fasting and Move their screens) and holds for its shortcuts, as Classic's
rings do (Steve, Dec 2026: "there's 2 clicks when it can be 1 to get to the
details"; `YardRing.onPress` / `onHold`; the Fasting ring holds the fasting streak inside it, a moon over the number (not a flame: that's the Hound streak's), so the bar stays one row and the trees show, `YardRing.streak`); the bar between them opens Your day.
Labels never go above the glass bar's bottom (`hudBottom`), and never cover
another label or a thing (the tags too: each moves to the nearest spot clear of
the ones before it) (Steve, Dec 2026: "so they appear without overwritting,
even if they're less characters"): `yard3d/yardLabels.ts` places the tags, then
each chip in its own spot (water over the bowl, training under the shoes, the
heart over its stake, the rivalry beside its flag) or the nearest one clear of
the labels and of the world's `keepOut()` (the scoreboard, your hound, the bowl,
the shoes, the friend's dog, the heart). Chips are short ("ATL +14.5k",
"0/10 min"). The Move Board's label is blue, like everything about moving with
others (not the league's colour). The
camera stands back far enough for the flag and the Move Board to sit apart. Four labels stand at most (Steve, Dec 2026, a crowded screenshot: "Yes, build that"; `standingLabels` in `yard3d/yardLabels.ts`): Your hound, Your games, the featured Global and one goal of the day (today's training run while it's to do, else water or Breathless minutes, whichever is nearer done and not done). The rest (the Move Board, a pair streak, the rivalry, the other goals) show their label for 5 s once the camera's back after a tap (`peek`, `PEEK_MS`). A tag is as wide as its words (`tagWidth`) and stays by its thing: just over it, else just under it pointing up (the surface's `footOf`), else beside it, never across the yard; the hound's follows it where it rests. Labels on each to start (Steve:
"Labels always on start"), and an eye in the yard's bottom right corner hides or shows them, kept on the phone (`useYardLabels`, `hound.yard.labels`; Steve, Dec 2026: "maybe give an option to hide them"). The yard fills the screen between the top bar and the tab bar with the action under it in view (`YARD_RESERVE`, 1:1.12 to 1:1.5); the camera keeps its view across (`HALF_ACROSS`), so a taller yard shows more sky and lawn. The doghouse's name is a sign over the door sized to the name, and tags keep clear of it. The running shoes are sneakers (`sneaker()`: a shaped upper on a white midsole and dark tread, laces and the ankle's opening). A tap moves the camera to it and opens that section in
a sheet (the same cards Classic shows, opened), or Pair streaks / Train. Under
the yard is one action (Steve: "the most urgent thing"): Needs you's first row
(a friend or pair request wins: "Urgent items ... can take precedent"), else the
last thing tapped today (kept on the phone, `hound.yard.last`: "The last thing
clicked can stay default for the rest of the day"), but turns waiting and
today's training run come before it (they go away tonight), then a pair
streak's turn, a hungry hound, the Move board. Each label points down at the
top of its thing (`ANCHOR`), a fixed width, and says what the thing doesn't:
the board's label names the board and league (the scoreboard shows the place),
the games label has the turns in red (no badge to clip); the glass bar's rings
are labelled STEPS, FASTING and MOVE. Under the yard: Ideas, closed, as in Classic, where they now come after the core
four so Your games stays on the first screen (Steve's staging review, Dec
2026). Needs you's card, the tours that point at Classic's parts, and the core
sections don't show in the yard; Customize Today's Order says it's for Classic.
A rivalry's section is its own kind (`team`: red, a flag), not the Move
board's blue.

- The Kennel's look (Steve, Dec 2026: "I need the Kennel view of the Hound to
  also appear on Today's new view. That will give users a bigger reason to
  switch"; "start with C. Let's do users dog and house at a minimum ... maybe
  the garden"): the hound wears what it wears in the Kennel and has its breed's
  shape (`yard3d/houndDress.ts` on `makeHound3D`'s `parts`, from `outfitOf` in
  `yard3d/outfit.ts`; every head, face, neck tag, body and feet kind has a
  shape, and a kind it doesn't know gets its slot's stand-in in its colour, so
  a new Kennel item still shows), the doghouse is its Kennel house
  (`yard3d/houses.ts`: all 11, the name's sign where each has room) and its
  garden's three plots stand in a raised bed along the fence right of the Move
  board (`yard3d/garden3d.ts`), read on focus (`useKennelYard`). A new Kennel
  wearable or house gets its 3D shape there too. The rest of the Kennel's yard
  items stay in the Kennel for now (Steve: "Ideally speaking, B is the target":
  everything; the bowl and toy restyling the yard's own are next).
- The yard's GL view is mounted only while Today is focused and Hound is in
  front (`Yard3D`: `useIsFocused` and AppState; the world is kept, only the
  canvas goes). Today stays mounted under Record, and a yard drawing every
  frame through a run got Hound killed when the phone went to the background
  (Dec 2026, two 0x8BADF00D crashes mid-run: expo-gl's resign-active handler
  `glFinish`es on its GL queue while that queue was stuck in a draw). Any 3D
  view that can sit under another screen does the same.
- Your hound lives in the yard (Steve, Dec 2026: "make the yard feel alive,
  since no Hound/Dog ever sits/stands in one place ... having the dog, hound/nag
  the user is also a good thing"; option A, moments from your own day, plus
  wandering): `yard3d/houndLife.ts` (`HoundLife`, a queue of go / do tasks over
  the hound's rig, poses sit, lie, sniff, drink, bow, beg) and
  `yard3d/useHoundLife.ts` (the facts, worked out on the phone). Any time it
  wanders between the garden, the bowl, the ball and the doghouse door (sniff,
  scratch, nap, sit and watch you; a weighted pick that never repeats). The
  moments: hello on the day's first look (`hound.yard.hello`), zoomies at the
  step goal once a day (`hound.yard.zoomies`), out of the yard while a walk
  records and back with a stick, muddy with the tub out by the bath rule (0169:
  muddy and not bathed), and the ball nosed toward the hoop with turns waiting.
  Nags are body language only (Steve: "I like the nagging staying body language
  only"): hungry begs, an afternoon short of steps sits with its leash, water
  behind the day noses the bowl. Night is 8 PM to 6 AM (`yardTimeNow`, and the
  Kennel's `yardTime`): it sleeps inside its doghouse, its head and front paws out
  of the door (each Kennel house's `bed` in houses.ts; the igloo's is all inside),
  and a tap only makes it peek out and yawn, the camera in close on the door
  (Steve, Dec 2026: "it should be in it's doghouse sleeping for the majority of
  the time"). A workout that reaches Hound at night (Move points up, or 1,000
  steps since the last look) brings it out to move round the yard for 30 minutes
  (`AWAKE_MS` in useHoundLife.ts, kept on the phone so a workout synced while
  Hound was closed counts), then it goes back in (Steve: "If I do a workout at
  10pm, I would want my hound to come out and move around some"). At night the
  front of the lawn has a soft warm wash, fading at its edges, and a faint warm
  pool under each thing you can tap (Steve, Dec 2026: "like a flashlight is on
  them, but not a spotlight"; he picked the soft one: `torch`, `pools`, `TORCH`,
  `POOL` in yardWorld.ts); a new tappable thing on the lawn gets a pool. Its label stays at its spot by
  the doghouse (Steve's pick) and its keep-out box is that spot; its line says
  "out with you" or "muddy". Reduce Motion keeps it still. The opt-in tour's
  second step shows it (zoomies). Only the picture: no server change.
- A stick and a bone pile (Steve's daughter's idea, Dec 2026; option A of the
  mock-up, Steve: "half the size, so it's there and can be clicked on, but not
  super obvious ... We don't need labels ... I like small glow"): a stick at
  the lawn's front left opens Fetch Trail and a small pile of bones at the
  front right, by the driveway, opens Bone Pile, each in one tap, only where
  that game is open (`useFetchTrailState`, `useBonePileToday`), with no label
  (`LabelKey` leaves them out) and a soft glow on the grass under it while that
  game's daily play Bones wait (`waitingBones`, 0414). Your hound plays with
  them (Steve: "the hound picking up the log and playing with it. Also, going
  over to the bone pile and the pile dropping flat"): it takes up the stick,
  prances a loop, shakes it, a play bow, and lays it back where it was, so a
  tap still finds it (`HoundLife.hasYardStick`; an interruption puts it back
  at once); and it noses the pile, which tumbles flat for the rest of the visit
  (`HoundLife.knocks`, `pileFall` in yardWorld.ts). Taps count as `tap_stick`
  and `tap_pile` on Admin's yard card. Only the picture: no server change.
- 2D or 3D (0447; Steve's daughter, Dec 2026: "Can there be a way to switch
  between 2D and 3d view for it? I like the 2D a lot and would want to have
  that version as my main view"; the mock "Today: the yard in 2D" and a video
  of both she liked): a 2D · 3D chip under the glass bar and the same choice
  under Customize Today's yard pick (`today_view.look`, '3d' to start,
  `set_today_yard_look`, `my_today_view`'s `look`; a copy on the phone). 2D is
  `yard3d/Yard2D.tsx`, in two parts so nothing sits on anything (Steve, Dec
  2026, the first version on his phone: "Overlapping images", "Crowded
  screens"): the Kennel's own `YardScene` at the Estate's view across the
  middle, the card's width, its fence just under the glass bar and the chip
  (the house, garden, trophies, bowl and your hound as the Kennel has them,
  less the toy, the ground item and, by day, the bed), and a front lawn under
  it, the rest of the card, where Today's things stand apart on a frame 362
  wide laid out for a lawn 270 deep (`AT`; smaller and centred on a short
  card): the friend's dog (a pair streak; not at night), the hoop at the
  driveway's end, the Move Board a step in front with its label between
  theirs, and along the front the heart, the stick, the bone pile, Pup Up's toy box, the
  running shoes with their chip under them and the featured Global (0448) on
  the driveway. Every thing is in `keepOut()`, so labels go round it; check a
  change at 361 × 541 (a tall iPhone) and 361 × 404 with every thing on. A new
  thing in the yard gets a spot on the front lawn there. It stands in for the
  3D world behind
  `YardSurface` (pick, screenOf, keepOut), so labels, taps and the action are
  TodayYard's for both; three loads only once 3D is shown. Still 1.3.0 only:
  the web and older phones keep Classic (Steve: "Don't want to make any more
  changes to devices that are no longer supported"). Admin's yard card counts on 2D, tried 2D
  and back to 3D (`note_today_yard` 'look_two_d' / 'look_three_d': letters
  only).
- Who sees it: `HAS_3D` builds only. Admin's two switches (Publish → Daily,
  `YardAdminCard editable`, `admin_set_today_yard`; Steve: "a switch for turning
  on the opt-in tour, and also a switch for just having it in customize today. I
  want to have non-admins try it out before a tour"): In Customize Today
  (`today_yard_config.customize`: everyone can pick it) and Opt-in tour on next
  open (`tour`: `YardTour`, the yard with four steps, Try the yard / Keep
  Classic, once a person, one pop-up an open like What's new, never on the quiet
  first day). With both off only admins and test accounts can pick it.
- Customize Today opens with Today's view: Your hound's yard / Classic
  (`today_view`, `my_today_view`, `set_today_view`; a copy on the phone,
  `hound.today.view`).
- Globals in the yard (0448; Steve, Dec 2026: "I want to be able to put a
  different global challenge on the yard to make it easier to get to"; FG1-5 on
  the design canvas, "Build it as mocked"): Admin puts up to 2 Globals On Today
  (Publish → Challenges → On Today, `YardGlobalsAdminCard editable`,
  `admin_set_yard_global`: a switch each, the prop, the order;
  `challenges.yard_on` / `yard_prop` / `yard_order`), and the yard shows one a
  day as a prop at the near end of the driveway (`yard3d/globalProps.ts`,
  `GLOBAL_X` / `GLOBAL_Z` in yardWorld.ts, key 'global'): a garden globe
  (Walk Around the World, distance), a putting green (Golf, Putt-Putt, Range),
  a ball cart (the ball games) or a yard sign with the game's name, by the kind
  (`propFor` in `yard3d/yardGlobals.ts`) unless Admin picked one; never loose
  balls (the hoop's ball means Your games) and no sponsor's name yet. Everyone
  who can see it gets it, from 3 days before it starts (0542; Steve, Dec 31 2026:
  the year's challenge didn't show the day before), in it or not (Steve: "the prop HAS to show people
  already in it, especially because I tend to add power users directly"):
  `yard_globals()`. Two slots, never an algorithm (Steve, Dec 31 2026: "I Need
  to have full control of what appears in TRY THIS... Not an algorithm", "one
  or two things max"; TS1-TS5 and Y1-Y8, `/mnt/project-files/try-this-slots/`):
  `todaySlots` is the first two in Admin's order (Admin's card says Slot 1 /
  Slot 2, and turning a third on asks which to replace; a third left on is
  never shown), and `pickYardGlobal` shows a slot you're in and never opened
  first ("YOU'RE IN!", a purple glow), then the first slot you could join
  ("TRY THIS · 1 OF 2"), then, in both, slot 1 as "YOURS" with your share of
  your goal for a goal each ("My 2027 · 41%"); no slots, no prop, and on a new
  account's quiet first day no invitation. Nothing rotates by the day. A tap on
  yours opens it; on one you're not in, `GlobalYardSheet` (Day x of y, players,
  friends in it, Join, See the challenge, and "Also try" with the other slot).
  Classic's Try this is the same slots you're not in and can join, in order,
  with Not now (a day, three times a week) and the quiet first day; nothing
  else fills it, and when the slots can't load it shows nothing. Opening any Global's page notes it opened
  (`note_yard_global(..., 'open')` in ChallengeDetailScreen). On Today (Steve, Dec 31 2026: "If I do 3 or 4 challenges, it
  tends to inundate people"; T1-T3, `/mnt/project-files/today-globals/`): the
  yard switch is Admin's "On Today" switch. Try this offers only those slots, and
  the new ones among the rest are the Games tab's red count, not a row on Today
  (Steve: "a flag on the 'Games' tab ... also in Yard Today"; 0481's
  `my_global_new`, with invites, club games and new community challenges:
  `games/gamesBadge.ts`, the same number in red on Games' Join pill; cleared by
  opening Join's Games chip or joining; never a Global you made or a test
  account's, and not on a new account's quiet first day). Never
  Globals someone is in (Steve: "I only mean to JOIN, the Games/challenges
  should NOT CHANGE"): Your games, the prop's "You're in!" and turns are as
  before. A server without yard_globals keeps the old Try this. Admin → Overview →
  Games → Globals in the yard (`admin_yard_globals_overview`: seen, tapped,
  joined from it, and who's in one and never opened it).
- Admin → Overview → Status → Today as your hound's yard
  (`admin_today_yard_overview`: on the yard, tried, back to Classic, the tour's
  answers, each thing tapped and each action this week, `note_today_yard`).

## Actions are on screen without scrolling

Steve's rule (Nov 2026): every action a user can take is seen when the
screen opens, without scrolling. On a challenge page, a game card with
something ready for you (Take your shots, your at-bats, your H-O-R-S-E
turn, your hole, the Derby) hands it to the page through
`usePinnedAction` (`mobile/src/components/PinnedAction.tsx`), which pins
it to the bottom; the card then leaves its own copy out. New games do the
same, and other screens keep their main action in view (pinned, or above
anything that scrolls).

## Challenge pages are picture first

Steve, Dec 2026: "All the challenge pages have WAY too many words, it's
difficult to know where to look at and it's scary or too much for some"; he
picked option B of the "Challenge pages: far fewer words" row on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY. A challenge's page says each thing
once, in a picture where it can:

- The header: the game's icon and the challenge's name, "Day 3 of 7" with a
  bar a day under it (`DayBar`), and a "Move points ⓘ" chip that opens 0270's
  note (`MoveChallengeNote`, no longer a card on the board). No tag repeating
  the game's name (a Chase or a Distance keeps its kind), no end date (it's in
  Details). The sponsor is one slim line (`SponsorBanner`: logo, "Presented by
  <name>", Visit, and their message under it in small type when they have
  one; the Global boards' `BoardSponsor` the same, never "Prizes from"); the prizes are three medals in a line (`MedalRow` in
  `ChallengePotCard`, All › for the rest and how they're paid).
- Each game's card is built from `components/picture/PictureFirst.tsx`:
  `GameHero` (your place big, "5th of 300", your score), `TodayPips` (today's
  tries as circles, or boxes for frames, holes and balls: done, ready,
  locked, the first locked one saying only "1,200 to go"), `RulesFold` (every
  sentence about how it works, the perks and their thresholds, folded into
  one "How it works ›") and `AroundYou` (the board's top 3 and the people
  either side of you, See all for the rest; the shared Leaderboard too).
- A card never repeats the game's name, the prizes, the player count or the
  Move points note, its one action is pinned (`usePinnedAction`, with no copy
  in the card while it's pinned), and not joined is one short line.

A new game's card starts this way: the picture and your place, the rules in
the fold, How to play for the controls.

## The Games tab says who you're playing

Games is Playing | Start | Join (Dec 2026, Inv2 on the design canvas; Join last,
Steve: "it has the least actions"; it was
Active | Join | Finished with a New challenge button): Start is Create's "Pick
the game" in the tab (`CreateScreen`'s `picker`: no Cancel, steps or Continue),
and a game you can start opens Create at Set the rules (`startAtRules`). Your
medals are a chip by the title (gold, silver, bronze), and Finished opens from it
(Inv5); each finished challenge's place is kept on the phone
(`hound.games.finishedStats.<user>`), so only ones not seen before are fetched. Join is only what's open to join (`DiscoverContent`'s `joinOnly`; Steve, Dec
2026: "Why is half of the join tab 'Start your own' ... We have a whole new
START tab"), with "Want your own game? Start one ›" to the Start tab; the
Discover screen keeps both.
Join is everything you could join (0429; Steve, Dec 2026: "Maybe Join can be
leveraged for games, clubs, challenges, etc. - this way it can get more usage";
Join1-Join2 on the design canvas; `games/JoinTab.tsx`): a search, a chip a kind
with its count (All, Games, Community, Clubs, Meet ups), and All with two of
each and See all, Invited first (the same list as the Games count). Every chip
has the same top, the search box and then the chips, so changing chips moves
nothing above the list (Steve, Dec 2026: "The Games pill is the outlier, and
moves the UI around too much"): Games is Discover's join-only list under them,
fed by Join's search (`DiscoverContent`'s `query` / `onQuery`, its own field
hidden), with only Filters and 3D under the chips, and "Nothing to join right now."
right under the chips on All only (Steve, Dec 2026: on the other chips "it's
redundant to keep saying Nothing to Join"; an empty chip says only "Nothing
matches that." when a search or filter missed). Clubs your club invites, then
public clubs you're not in from `join_clubs_suggest` (your friends' first, then
new this week, then ones with people near you); Community the featured and
popular community challenges you're not in (`joinByCode`); Pack the Pack
Activities on now or coming up you haven't joined; and All ends with "Got a
code?" (a community challenge's code, typed, pasted or scanned, `CodeJoinCard`,
and a rivalry's team code, `TeamCode`), with no chip of its own (Steve, Dec
2026: a Codes chip was "redundant with the All pill"). Joining opens it. Together keeps its Clubs,
Community and Pack sides; Join gathers them. `note_invite_flag` counts the
tab's places (`join_all` ... `join_teams`) on Admin's Invites and joining. A new
thing people can join gets a chip, or a section in one.

The Active list is split by who's in each challenge, not Global /
Personal (Steve, Dec 2026: "My daughter can't tell the difference"; "even
regional"; `groupLabel` / `GroupMark` in ChallengesScreen): Everyone on
Hound (a Global for everyone, a globe), Just for India (a Global for some
countries, their flags: `audienceCountries`, one heading per audience), the
organization, Clubs (a club's game, `clubId`), Community (`community`),
With friends, and Just you (nobody else in it). Headings show only when
there's more than one group. A new kind of challenge files under the one
that says who plays it.

## Invites you can't miss

Being invited, or a game starting in one of your clubs, shows in four places
(0428; Steve, Dec 2026: "When inviting to a challenge, where should the user see
the option to join. It should be something on the Today/Home screen, the Games
tab should also highlight with a flag that something is now joinable and if it's
in a club, the club should have a flag"; "'Needs you' get embedded or hidden
under 'Your games' ... folks may not open that up"; Inv1-Inv5 on the design
canvas). What you could join is one list on the phone (`games/joinable.ts`:
`challenge_invites` and 0252's `club_waiting`, invited directly winning over the
same game posted in a club), shared by every place so they agree:

- Today: Needs you, its own card above Your day (`home/NeedsYouCard.tsx`),
  always open, only while something waits: invites, club games, friend
  requests, a pack fast or Move together, a row each with its one button
  (`ActRow` in `games/JoinRows.tsx`; Join opens the game), an ✕ that only hides
  the row from Today on this phone (`useNeedsHidden`; Steve, Dec 2026: "The
  Today screen is all about quick actions, so hide if X is clicked. The join tab
  is intentional, so decline if X is clicked": the invite stays in Games → Join
  and its count), and hold for the other answer (Decline, Not for me, Not now)
  with a confirm. Two rows at a time, the next coming up as one's answered, and
  "+N more · See all" (Steve, Dec 2026: "the Need You can take up a ton of space
  ... only show 2 at a time"). Not now hides the card till tomorrow on this
  phone. In the games' purple (Steve: "Needs you for Games, should follow the
  color scheme for games"), the buttons orange. While it shows, Your games'
  "+N more" leaves those out.
- Games: a red count on the tab (`TabBar`): invites plus club games, until each
  is joined or declined (Today's Not now and ✕ don't clear it); Invited is first on
  Playing, Join's All and the clubs' strip (`InvitedCard`, `JoinableRows`), each with an
  ✕ that declines at once (hold asks first).
- Together → Clubs: "New in your clubs" at the top with Join; a club's row
  says "N new games to join" and the Clubs side keeps its count.
- A club's page: a new game you could join first in Our games, NEW until you
  join or a week has passed.
`note_invite_flag(place, action)` counts what each place showed and what was
done there; Admin → Overview → Status → Invites and joining
(`admin_invite_flags_overview`: invites waiting and unanswered after 2 days,
people with a club game to join, the Games count tapped, each place's seen /
joins / declines / Not now). A new way to be asked into something joins the
list and Needs you. Its What's new tour is `invites-2026-12` (on the tabs).

## Together: the feed and chats

Together → Friends is social first (0433; Steve, Dec 2026: "It's not clear about
adding friends and when the list is long, nothing makes me scroll down more ...
The activity isn't obvious ... I think we should also be able to see friends
workouts recorded in Hound ... Maybe even a different type of social / chat
functionality"; "Build all of it, including chats. Sharing recordings can be a
toggle per user, as well as a global setting I can modify"; Fr1-Fr5 on the
design canvas; `src/together/`):

- Friends (`FriendsScreen`): "Chats" with its unread count, then the invite bar
  always on screen (Invite a friend, My code, Find; the add panels open under
  it), friend requests, "Moving today · N of M" (faces with a ring once they've
  moved, a red dot while recording; `social_moving_today`, today's total from
  `move_board_totals` on their own day) with "All M ›", then the feed
  (`social_feed`, 14 days: friends' and your own walks, runs, hikes and rides
  recorded in Hound with the route, reps, and the old feed's wins, records and
  badges), each with 👏 (`social_cheer`, also a kudos once a day) and 💬
  (`social_comments`). A recording opens (`SocialRecordingScreen`, route
  `SocialRecording`): the route, numbers, who cheered, comments. All friends
  (`FriendsListScreen`, route `FriendsList`, `social_friends`): search, Moving
  today / In my games / New / A–Z, the whole list, 💬 to message, a floating
  Add friends.
- Sharing recordings: each person's switch (`profiles.share_recordings`,
  Settings → Share my walks and runs with friends; null follows Admin's
  default) over Admin's `social_config.share_default` (`social_shares`). A
  friend's route loses its first and last `privacy_m` metres (322, Admin's;
  `social_trim_route`) so where someone starts and finishes, often home, never
  shows. Recording now shows only for people who share.
- Chats (`ChatsScreen` / `ChatScreen`, routes `Chats`, `Chat`): one-on-one with
  a friend (`chat_open_dm`), a group of friends up to `max_group` (20,
  `chat_create_group`), and a club's chat for its members (`chat_club`, the club
  page's "Club chat"; its owner and organizers can remove messages). Text,
  stickers, nudges, a shared recording (its card and route) and a game (with
  Join). Reactions, mute, leave, block (`user_blocks`: no messages, out of each
  other's feed) and report (`social_reports`, Admin's card shows the one message
  reported, Remove it / Keep it). Slurs are refused and swear words masked
  (`social_clean`, the trash talk filter). Pushes through `send-social-push`'s
  'chat' kind, their own switch (`alert_chat_push_enabled`, Settings →
  Notifications → Chat messages), not muted, at most one a chat every 2 minutes
  a person; a comment is its 'social_comment' kind. Unread chats add to
  Together's red count on the tab bar (Steve: "When chats are present, we need
  an additional flag/count on the Together icon"; `together/chatBadge.ts`).
- Encrypted at rest (Steve: "how can we secure/encrypt chats to not be read from
  the database in clear text?"): a message's words are only ever in
  `chat_messages.body_enc`, AES-256 (pgcrypto's `pgp_sym_encrypt`) under
  `chat_key`, a random key in Supabase Vault made by 0433, so the table, a
  backup or an export holds ciphertext; only the chat functions decrypt, for the
  chat's members. Anyone with the database's own admin rights can still reach
  the key: end-to-end encryption (keys only on phones) would be a native build
  and give up the server's filter, pushes with text and club history. Admin's
  "Show the message in chat pushes" off makes pushes say "New message".
- Seen, tapbacks, reply and delete (0435; Steve, Dec 2026: "is there a mechanism
  to show 'read' when someone reads a message (and maybe, how many read for a
  group message)", "tapback messages, similar to the leaderboard tapbacks. Also,
  delete message"; Rd1-Rd7 on the design canvas, "Build it as drawn"). Seen comes
  from each member's `chat_members.last_read_at` (`chat_seen_json`, in
  `chat_messages_list`'s `seen`; a club's members are `club_members`): one-on-one,
  "Seen 2:14 PM" with their face under the last message of yours they've read; a
  group or club, "Seen by 2 of 3" (or everyone) under your latest message, which
  opens who read it and when, who hasn't, and Nudge (`SeenSheet` in ChatScreen).
  Both ways: `profiles.read_receipts` (Settings → Together, Send read receipts;
  null follows Admin's `social_config.receipts_default`), off means no one sees
  your Seen and you see no one's. Tapbacks are the leaderboard's chips
  (PersonActions') on the bubble's corner, yours highlighted: tap to add or take
  back, hold for who (`chat_reactors`), double-tap a bubble for 👏. Hold a message:
  the tapback bar, Reply (`chat_send`'s `p_reply`, a quote in the bubble,
  `reply` in `chat_message_json`), Copy (text and nudges), Report, Delete for
  everyone (no confirm: "Message deleted · Undo" for 5 s, `chat_undelete_message`,
  the writer only, within a minute). A deleted message stays a day as a line
  ("You deleted a message", "Message deleted", "Removed by an organizer";
  `chat_messages.deleted_by`, no words, no reactions). Admin's Together card:
  the default switch, who has them on or off, "Seen by" opens and nudges,
  tapbacks and double-taps, replies, deletes and undos, removals
  (`admin_chat_extras_overview`, `admin_set_receipts_default`; taps through
  `note_social`).
- Translate in chats (0460; Steve, Dec 2026: "if there is a way for folks to
  write in their native and we can translate to English, that would be great";
  Tr1-Tr5 on the design canvas). A message from someone else that isn't in your
  language gets a small Translate under it: the phone guesses each message's
  language (`together/langDetect.ts`: the script, else common words and
  letters; null when unsure, so short ones get none), never by the friend's
  country. A tap shows it in your language in place, tinted, with "Translated
  from German · See original"; after your second tap in a chat a one-time card
  offers Always translate for that chat (`chat_members.auto_translate`,
  `chat_set_auto_translate`, a person's own), and then each one arrives
  translated (`together/chatTranslate.ts`, `useChatTranslate`). Your language
  is the phone's (`phoneLang`), or one picked in the chat's ⋯ menu (Translate
  into, kept on the phone); the link's few words are in your language
  (`uiWords`). One-on-one, groups and club chats; text and nudges. What's sent
  is never changed. The `chat-translate` Edge Function (`ANTHROPIC_API_KEY`,
  Admin's model, Haiku to start; deploy with `supabase functions deploy
  chat-translate`) reads only the caller's chats (`chat_translate_need`,
  service only), keeps each translation encrypted like the message
  (`chat_translations`, `chat_translate_save`), so the next reader in that
  language gets it free, and counts what it makes to the person's day
  (`chat_translate_config.per_day`, 200). Comments on the feed get the same
  Translate (0464, `CommentList`'s `useCommentTranslate`; Steve, Dec 2026, Hindi
  comments on his walk): one tap a comment, no Always translate, kept in
  `social_comment_translations` and counted to the same day; the function takes
  `kind: 'comment'`. Admin's Together card has its part
  (`admin_chat_translate_overview`, `admin_set_chat_translate_config`: the
  switch, the limit, the model, how many, reused, languages, the taps, cost).
  The privacy policy says so.
- Admin → Overview → Fitness → Together: feed and chats (`admin_social_overview`,
  `admin_set_social_config`: the switches, the privacy zone, a group's size;
  sharing, feed opens (`note_social`), cheers, comments, chats, reports and
  blocks). The privacy policy says so. Deploy `send-social-push` with it.

## Switches show when they're off

Every `<Switch>` sets `trackColor`'s `false` and `ios_backgroundColor`,
both `withAlpha(colors.text, 0.3)` (Steve, Dec 2026: Admin's Test account
switch was "invisible to me"): an iPhone draws an off switch's track from
`ios_backgroundColor` alone, so without it a white thumb sits on the white
card in light mode. New switches do the same.

## The five tabs

Today · Move · Games · Together · Hound (Steve, Dec 2026, after his
daughter liked the website's five categories: "Is there a way to update the
navigation to align with 4 or 5 of these? Specifically, the YOU page can be
modified to Account or Hound", then "Build the recommended tab bar with
layout E"; Nav1-Nav5 and You5-You6 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
`MainTab` is `'home' | 'move' | 'games' | 'together' | 'hound'`
(`navigation/types.ts`); `Main`'s `tab` param also takes a side ('fast',
'friends', 'clubs', 'community', 'pack') and the old names ('challenges',
'you', 'fasting'), which `tabTarget` in `tabs/mainTabs.ts` turns into a tab
and its side, so a push or link from an older build still lands. Elsewhere
in this file, the Challenges tab is Games, the Clubs and Friends tabs are
Together's sides, and You is Hound.

- Each tab in the colour of what it's for (`tabs/tabColors.ts`, light and
  dark): Move green, Fast orange, Games purple, Together blue, Hound gold
  (Move, Games and Hound are Today's section colours), Today lavender. The
  bar (`components/TabBar.tsx`) fills the icon, colours the label and puts a
  dot under the one showing; Together carries the clubs badge plus unread
  chats.
- Move (`tabs/MoveTab.tsx`): Move | Fasting at the top ("Fasting", not "Fast":
  beside Move it read as moving fast; Steve, Dec 2026; `TabSwitch`, kept on the
  phone). Move is the Move screen with `embedded` (no Back row) and "Your
  steps" under it (Goals, Stats & records, Journeys, Health data). Fast is the
  Fasting screen with `embedded` (only the open fast's plan above it); no Fast
  side for anyone who told Fasting they're under 16. The Move and Fasting
  routes still open over the tabs from Today, pushes and widgets.
- Games: the Challenges screen, titled Games: Playing | Start | Join, the
  medal chip opening Finished, and a red count for what you could join
  ("Invites you can't miss").
- Together (`tabs/TogetherTab.tsx`) is people, Games is challenges (0434;
  Steve, Dec 2026, from a user: "Clear lines of what's the difference between
  Friends (one on one), Club (common interest?), community (group challenges?),
  and packs (in person)"; TP1-TP5 on the design canvas): Friends | Clubs | Meet
  ups (kept on the phone; a kept 'pack' becomes Meet ups), one line under the
  switch saying what each is (`LINES`). Clubs is ClubsScreen with `part`
  'clubs'; Meet ups is Pack Activities (PackFunHubScreen with `embedded`: "Plan
  a meet up"; the feature and its own screens keep their name). Community
  challenges live in Games → Join (the Community chip, with what they are and
  "Make your own community challenge"); an old `Main` `tab` of 'community'
  opens Join there (`tabTarget`'s `join`, ChallengesScreen's `openJoin`,
  JoinTab's `initialKind`), 'pack' opens Meet ups. New community challenges
  count on the Games tab and a dot on the chip (`games/communityNew.ts`,
  `my_community_new`), cleared by opening the chip (`mark_community_seen`);
  the clubs badge no longer counts them (`clubs_badge`, 0434). Its What's new
  tour is `together-2026-12` (on the tabs).
- Hound (`tabs/HoundTab.tsx`, layout E): your hound in its yard, the Kennel's
  own `YardScene` (its house, what's in the yard, the hound in its look; Steve,
  Dec 2026: "the Hound is too blank"; Tap <name> opens the Kennel), its name, Bones (BonesSheet), level and XP (the ladder) and Hound
  Score; What feeds <name> today: Goals (today's goals as Today scored them,
  `houndProgressNow` in `goals/hound.ts`), Move (today's Move points),
  Fasting (by Your day's rule, `fastingPillar`) and the Kennel (its mood),
  each with chips to where it's done; More of <name>: Badges, Your look
  (AvatarSheet), Pack Activities, Your team / Join a team; then App
  (Settings, Help, Instagram, Facebook).
- Admin: Time in Hound names each tab and side (`tabArea`: Today, Move, Fast,
  Games, "Together · Clubs" ..., Hound), so its card shows where time goes in
  the new tabs; older visits keep the old names.
- What's new (`tabs-2026-12`, first in `WHATS_NEW`; Steve: "Build the tour as
  drawn", Tour1-Tour3 on the design canvas): three steps, Move & Fast,
  Together (with "Challenges is called Games now") and Hound, each with a
  title and chips. A tour with `onTabs` points at the tab bar, not at Today's
  parts: the bar measures each tab in the window (`tabs/tabRects.ts`, keys
  'tab:<id>') and Today shows it as `TabsTour`, a full-window overlay, the tab
  glowing in its colour and your hound just above the bar; tapping the tab is
  Next. The same rules as every What's new (once per person, one per open, not
  on the quiet first day, covered by a new account's first tour) and the same
  counts on Admin.
- A new screen that belongs on a tab goes on its side with `embedded` (no
  Back row, no SafeArea top: the top bar and the tab bar are there); a new
  tab name in a push or link joins `tabTarget`.

## Home is one tap away

Every screen opened over the tabs has a round house at the right of its
Back row (`HomeButton` in `components/HomeButton.tsx`; Steve's pick, Dec
2026, "A with a house" in claude.ai/artifact/MFQH25sJXatYLYKtAstFBT): it
goes to Today with `popTo('Main', { tab: 'home' })`, clearing the screens
above. A screen with a text Back ("← Back", "← Clubs") uses `BackRow`
(the Back and the house in one row); an arrow-and-title header puts
`<HomeButton />` last in the row (it keeps to the right end itself).
New screens do the same. Never `navigate('Main')` from a screen on top of
it: in React Navigation 7 that pushes a second Today; use `popTo('Main')`.
Back goes to where you came from (`goBack`). A screen opened from outside
the app (a tapped push, a widget, a challenge or club link) opens with
Today right under it (`openOverToday` in `navigation/openOverToday.ts`),
keeping the Today already open, so Back from it is one tap home.

## Today screen layout

Steve's agreed layout for Today (`mobile/src/screens/HomeScreen.tsx`,
tiles in `mobile/src/home/TodayTiles.tsx`). Keep it when adding or
moving anything, and ask before changing a fixed spot. Today is a grid
of tiles, each opening a sheet with the full cards; testers found the
old stack of cards too much at once.

Streamlined (Steve, Nov 2026: "too much information is overwhelming"):
Today opens on the basics, built around Hound's three pillars (steps and
workouts synced from Health or a watch, intermittent fasting, and what
you log or time in Hound: Move points). Everything else is an extra in
Customize Today (`home/CustomizeTodaySheet.tsx`, also Settings → Today),
off for everyone until they turn it on, saved per account (0278,
`today_prefs`; `useTodayExtras` in `home/todayExtras.ts`): Week in
review, Move rank, Journey, the Goals card (0287: the Goals tile from
before Your day, rings or hound trails, `GoalsTile` in
`home/TodayTiles.tsx`; Steve, Nov 2026: some users liked it), the Fasting card, holiday decorations, and
your hound at the top (`hound_top`), and the one line (`one_line`; it was
on until turned off, and since 0342 it's off like the rest, Steve, Dec
2026: "the Today page has too many words"; Admin counts who turned it on,
`line_on`). A new extra joins `TODAY_EXTRAS`,
`set_today_prefs`'s keys and `admin_today_overview` (Admin → Overview →
Status → Customize Today, which also counts Your day's taps). Customize
Today opens with Look: Dark / Light, for all of Hound on this phone (Steve,
Dec 2026: moved from Settings, where people didn't find it), then, with a
water goal, Water on Your day: Slim row or Big panel (0318; `water_big` in
`today_prefs`, not one of the switches; everyone with a water goal before
0318 kept the big panel).

Today, cleaner (Steve, Dec 2026, "I like all the recommendations"; mock-up
claude.ai/artifact/Xf6MzYHP8FsKjxAtWvuLWH, kept in case people want the
old look back): each number shows once and each card says it in a line.
Your day's rings show only progress, with a tick when done (no "100%" or
clock inside; the number under says it); Move keeps the day's total,
steps + Move points, and nothing more (Steve: people who focus on workouts
more than steps should see a score for it; what workouts added is on the
Move screen it opens); water is a slim row like Breathless minutes
unless Big panel is picked; the hound is one line on an ordinary day; Up
next has one count and, with two or more games, "Play your turns" as its
one big button; the top bar's Level and Bones are one chip with two taps.
Pictures over words (0343's batch; Steve, Dec 2026: "the Today page has
too many words", option 3 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY,
"cleaner since most people will be in at least 2-3 Global challenges"):
the Challenges tile ("Challenges · 4") is each running challenge's game
icon with your place under it ("2nd"), or its short name where Today has
no place (a game ranks on its own board), and the short names in a line
(`ChallengeIcons` in `home/TodayPictures.tsx`; icons and short names are
`kindIcon` / `kindShort` in `data/challengeIcons.ts`); Move rank ("Move
rank · #1 of 38"; Step rank until 0346, Steve, Dec 2026: "Instead of Step
Rank, can we make it Move Rank?") ranks by today's steps + Move points,
the Move ring's total (`my_daily_move_rank_change`), and shows the friends
just above and below you on it, you highlighted (`StepNeighbors`,
`my_move_neighbors`, 0346, on 0343's `my_step_neighbors`: friends only,
since Hound shows no stranger's name or steps), or the number as before
with no friend moving; the tile opens the Move rank screen (0355, Steve,
Dec 2026: "an overall ranking card that gives a summary of folks on Hound,
with country flag and place"; `rank/MoveRankScreen.tsx`, `move_rank_board`:
today or the last 7 days, your place on Hound and in your country (from 3
there) and against the day or week before, steps + Move points = total,
your best place this week, everyone together, the top 10 with flags (friends
by name, anyone else by their username, or their hound's name with a paw
when they have none: 0399, Steve, Dec 2026, every stranger read "Scout 🐾",
the name a new hound starts with; `board_name` / `board_username`, which the
Move board, who passed you, its pushes and Fetch Trail's target use too), the countries
by their average per person, and you and your friends with each one's
place on Hound; opens counted for Admin → Overview → Status → Move rank,
`admin_move_rank_overview`); Stats & records keeps the step ranks; and Up next with two or more
games shows them as icons with short names under Play your turns ("PPK ·
Lanes", +N more) instead of a sentence.

Sections open and close (0400; Steve, Dec 2026: "since it can be
overwhelming, let's always show Your Day and make the other cards
collapsible"; "start out collapsible and have users click the labels"; the
"Today: Your day always open" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
Your day always shows in full; Your hound, the Move board and Your games start
closed, each a slim bar in its colour with its label, one line of what's inside
("Alfie is hungry", "#6 of 39", "4 turns waiting" in orange) and a caret
(`SectionHead` in `home/sections.tsx`). Tapping the label opens it, and a section
opened on an earlier day starts closed again each morning (0424; Steve, Dec 2026:
"I want the Today sections to be close each morning. The Customize today can be
reversed to ask to keep them open. Default closed is a better view"), unless
Customize Today's "Keep them open" is on (`keep_open` in `today_prefs`, off for
everyone to start): then it stays open on this phone (`home/sectionOpen.ts`).
0400's "Close them each morning" (`close_daily`, the old way round) is no longer
read. The caret closes it. Open, the Move board's "#6 of 39 ›" opens its board and Your
games' count ("8 ›") its list (unpin, hide, drag), since the label now opens
and closes. The morning check-in (Collect) is never closed. A tour that points
inside a closed section opens it while it shows (`forcedOpen` in HomeScreen:
the first tour all three, a What's new tour the ones its steps are in). Their
order is Customize Today's Order on Today (Your day first, arrows for the other
three; `today_prefs.order`, kept by `set_today_prefs` when a save doesn't send
it; `useSectionOrder` / `moveSection` in `home/todayExtras.ts`), which replaced
0360's "Move board higher" (`board_high` still sets the order until one is
saved). Opens and closes count in `note_today_tap` (`section_open_<kind>`,
`section_close_<kind>`), and Admin → Customize Today shows who moved them and
what they put first. Its What's new tour is `sections-2026-12`. A new section
under Your day joins `CollapsibleSection`, the order and `SectionHead`.

A colour for each kind of section (Steve, Dec 2026: "everything is simply a
rounded rectangular card without any detail to differentiate"; option B of
the "Today: a colour for each kind of section" row on
claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "build the tinted cards on
Today"): `home/sections.tsx`. Your day is activity, green with a heartbeat;
the Move board is Move points, blue with a bolt (and the Move ring is blue
too); the Kennel, Fetch Trail and Bone Pile are your hound, gold with a paw;
Your games is games, purple with a trophy. Each card gets a faint wash and
an edge in its colour (`sectionCard`) and its label is a chip with the icon
(`SectionLabel`), both looks (`sectionColor(kind, mode)`: lighter on dark,
deeper on light). Orange stays for Play buttons and anything to act on
(Collect, Play your turns, a turn's dot). A new Today section picks one of
the four kinds, or a new kind with its own colour and icon.

Above the scrolling grid, outside it, one notice at a time
(`components/NoticeSlot.tsx`: the first of these that wants to show; the
next takes its place once it goes): the offline strip (OfflineStrip,
0271, only with offline mode on in Admin: no connection, things waiting
to sync, or one that couldn't), the maintenance heads-up while an Admin
window is near (MaintenanceHeadsUp, 0190), "A new version of Hound is
ready" (UpdateReadyBanner), "Hound can't see your steps" when Health has
shown 0 steps for three days and today (HealthZeroBanner, 0205; Fix it
says how, x hides it until tomorrow), then the announcement banner. A new
notice takes a `useNoticeTurn` id in that order.

Inside the scroll, in order:

- First, above everything: Today's one line (`home/TodayLine.tsx`,
  `home/todayLine.ts`; Steve picked version A of the mock-up
  claude.ai/artifact/GJqj1VqeT3YxacL57rznFR): the day in one sentence,
  worked out on the phone from what Today already has. Up to three facts
  in order: the step goal (left, or done; nothing pushing steps after
  10 PM), the fast (when it ends, or done), the games waiting (one by name,
  or "N games"); with none, the streak or the hound. No filler ("nothing's
  waiting" is left out). Each fact is a link to where it's done (Goals,
  Fasting, the game or Up next, the Kennel). Not for a new account (Steve,
  Nov 2026: "totally confusing for someone's first time"): hidden until a
  new account's first week is over (its seven days, `starter_paths.ends_at`,
  even if every step was done on day 1) and while You're in shows, and
  until Today knows which (no flash). Once a day, at a random
  moment, the hound says it ("Biscuit's ready: ..."): the first time Today
  comes into view after a time picked at random between 7 AM and 9 PM
  (`useHoundSaysIt`, kept on the phone), so it's a surprise tied to when
  someone opens Hound. Taps and the hound's days count for Admin (0283,
  Customize Today's card). It's a Customize Today switch (`one_line`),
  off until turned on since 0342.
0. A holiday theme's countdown pill and garland, only while one is
   scheduled (Admin → Holiday themes, 0184) and only for people who
   turned Holiday decorations on (an extra). Decoration only: the tiles
   get a trim (snow, marigolds) and Your day a corner piece, and
   snow / leaves / confetti drift over Today (off in Settings → Today,
   still with Reduce Motion). The pill opens the theme's note; the ✕ in
   it (Steve, Dec 2026, option C of
   claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY: "a lot of words" in a
   pop-up) turns the Holiday decorations extra off at once, with Undo on
   a toast; Customize Today turns it back on.
- Today's tour (0349, Steve, Dec 2026: "New users should be able to get
  in and then be guided"; `home/TodayTour.tsx`): once, after the welcome
  wizard (`my_today_tour`), the hound shows Your day, Your games and
  itself (the Kennel and Fetch Trail, or its strip), one at a time with
  the rest dimmed, each with Skip and Next (Got it on the last;
  `note_today_tour`). Three steps, never more.
  The first open is quiet (Steve, Dec 2026, watching someone set up: "it
  showed all the guided flows at the same time. It took forever to get to
  the Today screen ... First experience matters and has to be a LOT
  faster"; `onboarding/freshStart.ts`, set as the wizard finishes or when
  the first tour is still to show): for the account's first 24 hours on
  this phone (kept per account, so locking the phone, leaving Hound or
  starting it again doesn't end it; Steve, Dec 2026, his phone locked on a
  new account and the Move board check-in was waiting: "We have to wait
  longer before showing NEW SHIT to new users"), Today and the tour only,
  pop-ups become toasts (`takePopup`), and no Try this, Move board
  check-in, notifications card or ask (`offerPushAsk`) or What's new
  (`useFreshStart` on Today). A new card,
  pop-up or tour on Today checks `isFreshStart()` too. The parts report where they are in the scroll
  (`tourMark`); Today still scrolls while it shows (the dimming and tip scroll with it), and it scrolls to the part again whenever the part moves (a card loading above it pushed Your day's tip under the tabs, and Today was stuck: Dec 2026).
1. Needs you (Dec 2026, "Invites you can't miss"): its own card above Your
   day, only while something waits on you, never closed; Not now hides it
   till tomorrow. **Fixed: above the tiles.**
   For a new account that never reached Your first games, "You're in" (YoureInCard, 0222): the Global
   challenges it was put in (up to 3, once, on the first open after the
   welcome wizard), each with what to do now and Leave / Undo, until
   Got it. After that, in the same spot, Try this (`home/TryThisCard.tsx`,
   0281, the streamlining's third part): Admin's two On Today slots you
   can still join, in their order (swipe; See it, Join; `todaySlots`, see
   Globals in the yard), and nothing else. Not now hides it for the day on
   the phone and three of them step it aside for a week (`try_this_not_now`). Admin → Publish → a Global's
   megaphone announces it: Send a push (0228), filled in for it and sent
   to everyone not in it (`AnnounceGlobalPanel`; its row shows sent,
   opened and joined). The full list is Challenges
   → Join, grouped (`GLOBAL_GROUPS`: Step races, Sports, Board & casino
   games, Fitness habits; a new kind joins `GROUP_OF`). **Fixed: above the
   tiles, so it's seen without opening anything.**
2. Goal setup, while it's open (GoalSetupCard); it takes Your day's
   place.
3. The tile grid:
   - Your day, full width across the top (Steve: "I love the proposed
     Your day card"; `src/home/YourDayCard.tsx`): a ring for each pillar
     side by side. Steps (the step goal's ring, today's steps and "of
     10,000" or "Goal hit"; opens the Goals sheet) always, called "Steps &
     workouts" with today's workouts under it when there's no Move ring; Fasting (the live clock
     and what's left, or Start and your plan; opens Fasting) once you've
     started a fast, or before a first fast if you ticked Intermittent
     fasting (0272), never for under-16s; Move (today's total, steps +
     Move points, the Move screen's number, against the step goal: "of
     15,000" or "Goal hit" under it, its ring filling toward it (Steve, Dec
     2026: 10,000 is as easily two strength workouts as 10,000 steps; it
     was the weekly workout goal, which ticked with nothing saying why);
     a + before there's a number; opens
     Move) if you ticked Activities, Strength or Workouts, already
     have Move points today, or answered before those checkboxes existed.
     Its header is "N of M goals" and the streak; under the rings,
     Breathless minutes once it's on (0315), then water (the slim row, or
     the big panel by Customize Today's choice). With the Goals card extra on it swipes sideways to the
     Goals card (0287), then to the Fasting card if that's on too. With the
     Fasting card extra on, once you've started a fast
     it swipes sideways to the Fasting card
     (`src/home/TodayFastingCard.tsx`): the ring with the clock,
     the stage, what's left to your goal and the next stage (or the phase
     game that's open, 0269), or between fasts your plan, the week and
     your last fast; along its bottom the numbers at a glance (streak,
     this week, Fast Points, longest). It's Your day's height
     (Steve: 90% of people see this, no white space), so no game slots
     here; they're on the Fasting screen. Dots under it; the
     phone remembers which was showing (`useTodayTopCard` in
     `home/todayPrefs.ts`), and tapping it opens Fasting.
   - The Move board (0359, while Admin has it on; "Daily reasons to open
     Hound" above): the morning check-in is the very first thing on Today,
     above the one line and Try this, until it's collected (Steve, Dec 2026:
     "that's the whole engagement and it allows them hit collect and see a
     streak"); then today's board sits under the Kennel and Fetch Trail (or
     the hound strip at the top), above Your games (Steve, Dec 2026: "the Kennel / Fetch
     Trail should still be above it"), or wherever Customize Today's Order on
     Today puts it (0400; 0360's "Move board higher", `board_high`, put it
     right under Your day). While it's
     on, the Move rank extra's tile doesn't show (the same board twice;
     Steve, Dec 2026: "why 2 move cards").
   - The Kennel and Fetch Trail, two tiles side by side (0342's batch;
     Steve, Dec 2026: Fetch Trail is "pretty popular, so I want to make it
     more prominent"; option D of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY;
     `home/KennelTrailPair.tsx`): each a picture across its top (your
     hound in its yard; your hound on the trail with a RUN badge) and a
     name and one line ("Alfie is hungry", "5th of 8 today"). Right under
     Your day, above Up next, wherever Fetch Trail is open (a 1.3.0 build
     and Admin's switch, `useFetchTrailState`); the hound strip (6.) then
     doesn't show. Taps count as `hound_strip` and `fetch_trail`. With Bone
     Pile open (0390, `useBonePileToday`) the row is "Your hound": the Kennel,
     Fetch Trail and Bone Pile three across, each a third of the row so all
     three show, in a row that scrolls for a game your hound gets later
     (Steve, Dec 2026, option C of the "Today: the Kennel, Fetch Trail and
     Bone Pile on one row" mock-up); Bone Pile's tap counts as `bone_pile`.
   - Your games (Steve, Dec 2026: Today was "overly crowded", the same
     games in Up next and in Challenges; version i of the mock-up's "Your
     games" row, claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY;
     `home/YourGamesCard.tsx`): Up next and the Challenges tile as one
     card, full width, under the Kennel and Fetch Trail. "Your games · 7",
     "+N more ›" for what isn't a game (opens the Up next sheet) and the
     mute bell by the title; Play your turns (N), or the one turn's button
     ("Bowl · Lanes"); then each running challenge once, turns first, as
     its game's icon with an orange dot where a turn waits and one word
     under it (your place where Today knows it, else the short name), five
     at most (four and "+N"). An icon opens the game's turn, or the
     challenge; muted, the button and dots go ("Turns muted · back ...").
     What follows about Up next is its sheet and Play your turns, which
     the card still runs; the Up next and Challenges tiles are gone.
     Your way (0356; Steve, Dec 2026: four Pinballs looked the same, and
     "I want to be able to also UNPIN from today, from this same screen";
     options A + C + D of the mock-up row "Your games on Today",
     claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): a game of two shows who
     you play (their initial on the icon, their first name under it;
     `my_today_games`' `vs`), the row scrolls to every game (five and a half
     show, so the last peeks) instead of "+N", and the pinned one comes first,
     then your own order, then the rest (`orderGames` in
     `home/todayGames.ts`). Hold an icon for its menu (`GameHoldMenu`: Play
     now, Pin first / Unpin, Hide from Today, Quiet its turns, Open). The
     Your challenges sheet has "Pinned first on Today" with Unpin, and on
     each row a pin, an eye (Hide from Today / Show) and a grip to drag the
     order (`ReorderRows`; the sheet stops scrolling while you drag). A
     hidden game is off Today altogether, turns too (`today_games.hidden`,
     `set_today_game_hidden`; a pinned one is unpinned), and stays on the
     Challenges tab with its pushes. Admin → Overview → Status → Your games
     on Today (`admin_today_games_overview`).
     Hold a Your day ring for its shortcuts too (0357; Steve, Dec 2026: "Let's
     do the same for the main circles"; `home/RingHoldMenu.tsx` over
     `HoldMenu`, the shared menu): Move (Record a walk, run or ride, or Open
     your walk while one records; Count reps; Log an activity; Open Move),
     Fasting (End your fast now, after a confirm that says whether it still
     counts toward the streak, or Start one on your plan from this minute; a
     plan or start time of your own and Open Fasting; before Fasting's age
     question, Start opens Fasting) and Steps (Goals and the last 7 days,
     Move rank, Log an activity, Stats & records). `note_today_tap` counts
     each hold ('ring_hold_<ring>') and the shortcut picked ('ring_<action>'),
     on the same Admin card, now "Your games and ring shortcuts".
   - Up next (it was Needs you), full width, while anything is waiting
     (`UpNextTile` in `src/home/NeedsYouTile.tsx`, the streamlining's
     second part, 0279): the one most urgent turn, with its button that
     opens the game's own screen (the ring, the court, the plate;
     `src/home/needsYouActions.ts`). Ranked live-clock games first (Steve:
     "with higher priority": your Chess move, a H-O-R-S-E turn, a Rally
     shot, a Roulette duel, Tic-Tac-Go, punches to slip; marked "On the
     clock"), then what goes away tonight, then the rest, the pinned
     challenge first among equals. With two or more games waiting, "Play
     your turns (N)" opens each game's screen one after another
     (`home/playTurns.ts`): back on Today, `PlayTurnsBar` names the next
     and opens it after a 3-second count (Go now, Stop), and after the
     last says so. With two or more games, Play your turns is the tile's
     big button and the first game is named under it ("..., then 1 more
     game"); its label counts everything waiting ("Up next · 3 waiting").
     Everything that isn't a game's turn (invites, friend
     requests, Bone Dig...) is "+N more", which opens the sheet. "Quiet
     this one" (in the sheet, per account, `challenge_quiet`) leaves a
     challenge out of Up next and Play your turns; it stays on the
     Challenges tab and its pushes still come. With nothing waiting it's
     a small "All caught up" tile in the pairs below. A plain card like the
     others (Steve, Dec 2026: the orange ring and button made it "too
     prominent on the screen"): its buttons are soft orange, solid only
     when the top turn is on a live clock or goes away tonight (`isUrgent`
     in `home/needsYouActions.ts`). Its bell-off button mutes it for 2 hours, 4 hours, half a day
     or till morning (Steve, Nov 2026; this phone only, `home/needsYouMute.ts`,
     logged for Admin by 0240): while muted it's the small tile ("Muted",
     how many are waiting, when it's back) and the sheet has Unmute.
     Pushes aren't muted.
   - Then two to a row, an odd last one spanning the row as a slim
     strip (its number with its lines beside it, not a half tile's
     height stretched across; Steve, Nov 2026): Up next (only when caught up or muted), Your
     challenges, and the extras that are on: Week in review (Monday
     until Tuesday noon, local), else today's Move rank. (Fasting is in
     Your day now, not a tile.)
   - Journey, full width, when you're on one and the extra is on.
   - Your first week is retired (Steve, Dec 2026: "do not need to have the
     first 3-5 things that pop up that give you bones"): Today no longer asks
     `my_starter_path`, so nothing starts or pays, and Finish setting up
     (`GET_STARTED_ON`) is off with it. What follows is how it worked.
     Your first week (`home/StarterCard.tsx`, 0282, Steve's mock-up
     claude.ai/artifact/KdjJsJ8YK3tvsFXHyn8MMf; one line since 0349: the
     step you're on, a bar a step and its button, tap for the list; and no
     "track your water" offer in Your day while it lasts), right under Your day, for
     new accounts (made after `starter_config.start_after`): a step for each
     part they ticked in the welcome wizard (goal: hit the step goal for a
     day, always; fast: start a fast, ticked Intermittent fasting and not
     under 16; move: log an activity / time a routine / a watch workout,
     ticked Workouts, Activities or Strength or nothing), then global: be
     in a Global (since 0285 the one Hound joined them to on the first open
     counts too, unless they left it). Each step's
     button opens where it's done; `my_starter_path` ticks and pays them
     whenever Today asks (a toast each), "Not for me" drops one, and once
     every step left is done the card's claim pays the finish and the
     Starter Bandana (`bandana_starter`) and closes Finish setting up too.
     Seven days (`starter_config.days`), then unfinished steps drop off and
     the card goes. While the next step is the Global, Try this is ringed
     and says "Step N of N". Amounts and on/off are Admin → Overview →
     Status → Your first week.
   - (Your hound's strip goes right under Your day instead of at the
     bottom on its birthday, or every day with the "Your hound at the top"
     extra.)
4. The notifications ask (PushAskCard), once you have a friend or a
   challenge.
5. Finish setting up (GetStartedCard), until the reward is claimed or
   it's dismissed; only for accounts made before the starter path (and
   never alongside it).
6. Your hound's strip (`home/HoundStrip.tsx`, 0281: it was a small
   tile): on an ordinary day a slim row, the hound's head and its mood in
   one line (`moodLine`); drawn large for its first three days ("Meet
   <name>", from `useHoundProfile`'s `bornOn`) and on its birthday (a
   party border). Opens the Kennel. Under it, in the same card,
   Fetch Trail (0328, Steve: "on the Today screen on the Hound card ...
   and the leaderboard as well"; `fetchTrail/FetchTrailToday.tsx`): one
   line and one row, never bigger (Steve: "should NOT expand much larger
   than this"): your place today against everyone ("You're 3rd of 12 today
   · 1st has 9,102"), your row (the leader's before your first run) and
   Run, which opens it; only where Fetch
   Trail is open (a 1.3.0 build and Admin's switch), counted by
   `note_today_tap('fetch_trail')`. Where it's open, the Kennel and Fetch
   Trail pair under Your day takes the strip's place, so this card shows
   only where Fetch Trail isn't.
7. "Customize Today ›", which opens Customize Today.

What each sheet holds:

- Goals: the goals card with the streak, and under the streak the last
  seven days (tap one to see that day's numbers in the card); "Earlier"
  swaps the card for the four-week grid (GoalHistoryCard). All of it is
  scored on the phone from Health data (`src/home/GoalsSheet.tsx`). Under
  the card, today's workouts and "Log a workout" (0204, for people without
  a watch; logged ones marked "Logged by hand", with Undo for 15 minutes,
  Hound's timed ones "✓ Timed in Hound"). Since 0270 the button reads "Log a
  workout / activity" and opens Move (log an activity, start a routine,
  log strength).
- Your hound: no sheet; the strip opens the Kennel straight away.

The You tab is now the Hound tab (`tabs/HoundTab.tsx`; "The five tabs" above).
- Up next: Your turns first, one row per challenge (all its turns on
  one line, ⏱ for a live clock), each with its button and Quiet this
  one; quieted ones after them, dimmed, with Unquiet; "Play your turns"
  at the top. Then Pack Activities, only when one is waiting on you (on
  now or coming up, with Join; Steve's ask, Nov 2026). No "Start a Pack
  Activity" here: that's on the Clubs tab and a club's page. Then
  invites and friend requests, pack fast invites (0261), then club games you can still join (posted
  to one of your clubs; Join or Not now, 0252), then Bone Dig, nudges and
  bounties. The tile's "N
  waiting" counts all of them but the quieted turns (a Pack Activity when
  you're invited, it's your club's, or it's live). Admin → Overview →
  Status → Up next has the numbers (turns tapped, Play your turns
  started, games opened from it, played to the end or stopped, and what's
  quieted).
- Your challenges: the pinned (highlighted) challenge's headline and
  its game's own view (every kind has one: the court, the track, the
  map, the doors...; `src/home/PinnedViews.tsx` and the *Preview cards
  in HomeScreen), with one button for what you can do now; then one
  line per other active challenge, then "All challenges". The card
  doesn't repeat the headline.
- Fasting: no sheet; Your day's Fasting opens the Fasting screen. Without
  it in Your day, the way in is "Try intermittent fasting" at the bottom
  of the Goals sheet (hidden for anyone who said they're under 16).
- Week in review: last week's recap.

One interruption a day (Steve, Dec 2026, for the Jan 1 launch: "limit
things by days, not open or bringing to the foreground"; he picked "One a
day, all shared"; `home/dailySlot.ts`): Today's pop-ups, What's new, the
yard tour and the notifications ask (Today's card and `offerPushAsk`) share
one slot per person per local day, kept on the phone per account. Pop-ups
asking together are weighed (`requestPopup`, `PRIORITY`: the year recap, a
level up, a Hound streak stop, the league result, a Journey stop, the
notifications ask, the username ask, the moon catch-up); tours and the
notifications card take it only once those had their chance (`slotLate`). What
doesn't get it waits for another day, or is a toast (a level up). The daily
bonus, achievements, new records and the goals' celebration cards are always
toasts, at most four queued. Not counted: the first day's tour, Health asking
again, the notices above Today, Needs you, and anything inside a screen the
person opened (How to play, flyovers). A new pop-up or tour on Today asks the
slot. A level up that
reaches a new rank plays its moon form's cut scene first (0264,
`kennel/MoonScene.tsx`), then the level-up card, as one pop-up; ranks
reached before the scenes shipped get a one-time "Your hound has changed
under the moon" (MoonCatchupModal), also one pop-up. Every scene can be
watched again from the Kennel's Moon forms.
