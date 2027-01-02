# Replay: Watching Film, What If, Clips and Reels — Design

**Date:** 2027-01-01
**Status:** Approved 2027-01-01, with the circle around a reel's player. Part 1, Watch, is built; part 2 is not.
**Domain:** `soccer-stats`, milestone 4 of `2026-12-23-soccer-stats-video-design.md`, which stays the authority
for everything not said here

Items marked _(call)_ are the author's decisions, not the coach's. Challenge any of them.

## Why

The coach wants to **review game film with coaches and players, to see where they can improve**, and to **make
highlight reels of players**. Of the earlier prototypes, the most useful was the film with overlays, a small map and
"What if". Today a finished run ends with pictures of its steps: the film itself can't be watched in the app.

## Goals

1. Watch the whole game with the map beside it, always showing the same moment.
2. Turn each overlay on or off by itself; several can be on together: shirt numbers, passing lanes, shooting window, space, offside line.
3. Pause, move players or the ball on the map, see what would have been open, and keep the result.
4. Save a moment while watching, with a note and the players in it, and find it again by player.
5. Turn one player's clips into a single video file.

## Non-goals

- The "who is who" timeline, and any other correcting of tracks: milestone 5. Reels don't wait for it, because
  the coach says who is in each clip.
- Suggesting moments for a player. It needs more named players than there are today.
- Overlays, the map or What if in a saved video file: milestone 5.
- Saying what players would have done next. What if shows what was open, nothing more.
- Markers for goals and substitutions recorded in the app. The December 23 design has them in this milestone, but
  they need the film time of each kick-off, which nothing knows yet. They move to a later one _(call)_.
- Access for players or parents, and sharing links. Players watch on a coach's screen.

## Anti-goals

- The screen opens with every overlay on. That is too much for children to take in.
- A guess looks like a fact: a number that wasn't read, a player off camera, an unsure offside line.
- Processing a film again loses or changes saved clips.
- The live app downloads more, or the sideline tracker changes, because Replay exists.

## Names

"Player" had two meanings: a child on the field, and the thing that shows a video. From now on:

| Word                                | Means                                                            | Where           |
| ----------------------------------- | ---------------------------------------------------------------- | --------------- |
| **Player**, `player`                | Always a person                                                  | Screen and code |
| **Replay**, `replay`                | The whole screen                                                 | Screen and code |
| `VideoPlayer`                       | The video with play, pause and time. Never shortened to "player" | Code only       |
| **Tracked player**, `trackedPlayer` | Someone followed in the film, perhaps without a known name       | Screen and code |
| **Clip**, `clip`                    | A saved piece of the film                                        | Screen and code |
| **Reel**, `reel`                    | One player's clips joined in one file                            | Screen and code |

- `viewer` already means the signed-in person. So the worker's step `viewer` becomes `replay`, labelled "Prepare
  Replay", and `film_core/viewer_data.py` becomes `replay_data.py`.
- The stats API uses "replay" for actions that are sent again after being offline. That is another service and
  stays as it is. Replay's own code lives in `film/replay/`, so the two never meet in one file.

## Approaches

**What to build first**

| Approach                             | Trade-off                                                                   | Decision           |
| ------------------------------------ | --------------------------------------------------------------------------- | ------------------ |
| **Replay first, the timeline later** | Useful soonest. The coach picks the players of each clip                    | **Coach's choice** |
| Both together                        | More players named from the start. A longer wait before any of it is useful | Rejected           |
| Everything on one screen             | No moving between screens. Naming tools clutter what children look at       | Rejected           |

**Where overlays are worked out** _(call)_

| Approach                                   | Trade-off                                                                  | Decision   |
| ------------------------------------------ | -------------------------------------------------------------------------- | ---------- |
| **In the browser, from places of players** | What if needs it there anyway, to follow a finger. One set of rules        | **Chosen** |
| In the worker, before watching             | Less work for the browser. What if would need the same rules written twice | Rejected   |

**How a reel is made** _(call)_

| Approach          | Trade-off                                                                                | Decision   |
| ----------------- | ---------------------------------------------------------------------------------------- | ---------- |
| **By the worker** | It has the film and ffmpeg, and could move to another machine. Needs the worker to be on | **Chosen** |
| By the video API  | Works without a worker. Puts heavy video work in a service meant to stay small           | Rejected   |
| In the browser    | Nothing on the server. Slow, drains a phone, and lost when the page closes               | Rejected   |

## The screen

`/games/:gameId/film/replay`, loaded when opened. The Film tab shows an **Open Replay** button once a run has
finished preparing it.
It shows the same film as that tab, if a game has more than one.

```
 Replay
 ┌──────────────────────────────┬───────────────┐
 │                              │   field map   │
 │            film              ├───────────────┤
 │                              │ Clips  [Everyone ▾]
 │                              │ 12:40 Good press
 ├──────────────────────────────┤ 31:05 Far pass?
 │ ▶ ─────●──────────────  31:05│ 48:22 Run in behind
 │ Shirt numbers · Passing lanes · …            │
 │ + Save moment   What if   Big video          │ Make #9's reel
 └──────────────────────────────┴───────────────┘
```

- **On a phone** the map and clips sit below the film. Everything works by touch, mouse and keyboard.
- **Controls:** play and pause (space), one frame back or forward (arrow keys, when paused), 5 seconds back or
  forward, and speeds ¼, ½, 1 and 2. The film has no sound, because preparing it leaves the sound out.
- **Big video** hides the map, clips and overlay buttons, and fills the screen where the browser allows it.
- **At first** the map and shirt numbers are on and the rest off. The browser remembers the coach's choice
  _(call)_, but never turns on What if.

### Overlays

All are drawn on both the film and the map, and space only inside the lines of the field.
The rules and values come from the prototype, which was tried on real games:

| Overlay              | Rule                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Who has the ball** | The nearest player within 2.5 m. Whoever had it keeps it unless another is over 1 m nearer. Nobody has it when the ball isn't known                                                                                                                                                              |
| **Shirt numbers**    | Only where the tracking gives one. Never a dash, a question mark or a guess                                                                                                                                                                                                                      |
| **Passing lanes**    | From the ball's owner to each teammate 3–40 m away. Red if an opponent is within 1.2 m of the line plus 0.12 m for each metre along it, else green                                                                                                                                               |
| **Shooting window**  | Within 25 m of the goal being attacked. Splits the goal mouth in 32 parts. A part is red if an opponent is within 0.5 m of the way there, or a keeper within 1.2 m. With no keeper known, one is assumed in the middle of the goal                                                               |
| **Space**            | The colour of the team that could be there first, going smoothly from one to the other. Blue for us and pink for them, or the colours of the shirts if the coach chooses so. Players count from where they will be in 0.7 s, and players off camera count for less the longer ago they were seen |
| **Offside line**     | Level with the second-last defender, the ball or the halfway line, whichever is furthest forward. Dashed when a quarter or more of the ground behind it is out of the picture, or the defender or keeper isn't seen. It marks a place; it never says "offside"                                   |

Each overlay can be on for the video, for the map, or for both. Its name turns both on or off. What was chosen is remembered in the browser.

- Red and green also differ without colour: a blocked lane has a dashed edge _(call)_.
- **Players off camera** are hollow rings on the map, where they were last seen. This is always on.
- The prototype's trails and outline of the camera's view are left out until someone misses them _(call)_.

### What if

1. **What if** pauses the film and copies that moment. Touching a player on the map while paused also starts it.
2. Drag players, rings or the ball on the map, or move them with the arrow keys. Moving the ball's owner takes the
   ball along. A player who was moved counts as standing still.
3. Passing lanes turn on if they were off. Every overlay that is on follows the finger.
4. The film can't change, so a moved player gets a dashed marker there at the new place. "What if" is written on
   both the film and the map for as long as it lasts.
5. **Put back** undoes all moves. **Save what if** keeps it. Play leaves What if; with unsaved moves it asks first.

A saved one belongs to a clip. If no clip is open, saving also saves the moment around the pause. Opening it goes to
that moment and switches between **What happened** and **What if**.

### Clips

- **Save moment** keeps the 10 seconds before the press and the 5 after. It saves at once and the film plays on. A
  small form then offers a note and the players, and can be ignored.
- Both ends can be moved afterwards, 1 second at a time or to where the film is now. A clip is 1–120 seconds.
- **Players** come from our team's roster, as shirt number and name. Those whose number was read during the clip come
  first. None is ticked in advance, as a number can be read wrong.
- The list is in game order, and can be narrowed to one player. Choosing a clip plays it and stops at its end.
- **Play all** plays the listed clips in order and stops after each, so there is time to talk. **Next** goes on.
  With a narrowed list, this is a review for one player.
- Deleting a clip asks first and says how many What ifs go with it.

### Reels

- With the list narrowed to a player, **Make #9's reel** shows that player's clips. All are ticked, and any can be
  left out. It says how long the reel will be.
- A reel is the clips in game order, cut straight from one to the next, at 1920×1080. It has no overlays, no What if,
  no sound and no name in the picture or the file name.
- **A circle shows who the reel is about** (the coach's choice). Before making a reel, the page shows the first
  picture of each clip, and the coach taps the player. In the reel that picture stands still for 1.5 seconds with the
  circle on it, then the clip plays without it _(call)_. Standing still, the circle can't slide off the player, and
  it needs no tracking.
- The circle is optional for each clip, for the player may not be in the first picture. It is remembered for that clip
  and player, for the next reel. Moving the clip's start removes it, as the picture is another one.
- While it is made, the page shows how far it is. Then it can be watched and downloaded. Changing a clip later does
  not change a reel: make a new one and delete the old.
- Other children are visible in a reel. Before the download the page says so once, in one line. Who gets the file is
  the coach's decision.

## Parts

### Worker: the whole game

The last step writes tracking only for clips named in the settings. It will write the whole game:

- `replay.json`: what holds for the whole game. Field, team names, colours, direction of attack, warnings, length,
  the length of a window, and a `made` id that changes with each making.
- `window-0000.json.gz` and so on: 30 seconds each, with the frames in today's format and the same `made` id.

Measured on ten minutes of a real game, half a minute is about 0.7 MB, or 0.17 MB compressed. A 73-minute game is
about 25 MB in 146 files. A phone loads only what it is about to show.

- The game is gone through once from start to end, so that players off camera are remembered across windows.
- `people.parquet` stays. Clips named in the settings stay for the command line, which scoring uses.
- **No long step is made again.** Only this last one changes, and the cache keeps the rest.
- Film processed before this gets **Prepare Replay** on the Film tab. It starts a normal run, in which every step but
  the last is reused. That relies on no earlier step having changed, so the plan checks it with a real game.

### Video API

| Entity       | Holds                                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `Clip`       | Video, start and end in film seconds, note, team member ids, who made it                                                          |
| `ClipWhatIf` | Clip, film time, the moment before and after moving: places, roles, numbers, ball, and the metres-to-pixels numbers of that frame |
| `ClipCircle` | Clip, team member id, and the place in the clip's first picture                                                                   |
| `Reel`       | Video, team member id, a copy of the clips' times and circles, state, progress, error, who made it                                |

- **A clip belongs to the video, not to a run** as the December 23 design had it. Film time stays the same when a
  film is processed again, so clips and What ifs survive it unchanged.
- **Queries:** `Video.replay` (links to the whole-game file and the windows, null until they exist), `Video.clips`,
  `Video.reels`.
- **Changes:** `createClip`, `updateClip`, `deleteClip`, `saveWhatIf`, `deleteWhatIf`, `setCircle`,
  `createReel`, `deleteReel`.
- **Access** is as for all film: owners, managers and coaches of the video's team. Each call checks it.
- Team member ids are checked against the team. Names stay in the stats API and are joined on the page. A note is
  the coach's own text and may hold a name, so it is never logged.
- Tracking files and reels are served as film is, through links that end after four hours or more. The page gets new
  links when one has ended, without losing its place. Compressed files are sent as such, for the browser to unpack.
- Deleting a video deletes its clips, What ifs, circles and reels, files included.

### Making reels

Reels have a queue of their own beside the steps, with the same lease, heartbeat and three tries. They are not steps:
a video has many, and they come after a run. The worker makes one at a time on the processor _(call)_, so a reel
doesn't wait for an hour of work on the graphics card. Every clip is encoded anew, because a cut without that can
only start at certain frames. The plan measures how long a reel of 12 clips takes, alone and during a run.

With no worker online the page says "Waiting for the processing machine".

### UI

In `ui/src/app/film/replay/`:

| Part               | Does                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `video-player.tsx` | `VideoPlayer`: the film and its controls. Reports the frame that is on the screen. Knows nothing of soccer |
| `tracking.ts`      | Loads the window being watched and the next one, lets go of old ones, and gives the moment of a frame      |
| `analysis/`        | The overlay rules as plain functions of one moment. No drawing and no React                                |
| `film-overlay.tsx` | Draws on the film                                                                                          |
| `field-map.tsx`    | Draws the map, and moves players in What if                                                                |
| `what-if.ts`       | The copied moment and its moves                                                                            |
| `clips/`, `reels/` | The list, the form, and making a reel                                                                      |

- Drawing follows the frames that the video really shows, not a clock, or overlays would trail behind the players.
- If a window hasn't arrived, the film plays on without overlays and the map says "Loading". Old places are never
  left on the picture.
- If a window's `made` id differs from the whole-game file, the film was processed again meanwhile. The page loads
  both anew.

## When something goes wrong

| What                                      | What the coach sees                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| The camera's place is unknown for a while | The film without overlays, and "No tracking here" on the map                                      |
| The ball isn't known                      | No lanes, and "Ball not found here". In What if the ball starts in the middle, to be put in place |
| Saving a clip fails                       | It stays in the list as "Not saved", with **Try again**. Leaving the page warns                   |
| A reel fails                              | A plain message and **Try again**                                                                 |
| Shirt numbers are missing or wrong        | Nothing is filled in. Correcting them comes with the timeline                                     |
| A run is being made again                 | Replay keeps showing the last finished result                                                     |

## Checks

- **Overlay rules:** tests with made-up moments for each rule in the table, both ends of the field included.
- **Worker:** windows joined together equal one long window; off-camera players cross from one window to the next;
  a run of an older film reuses all earlier steps.
- **Video API:** access for each call, clips surviving a second run, and a reel's lease, retry and deletion.
- **Page:** What if by touch and keyboard, saving while playing, a failed save, late windows, ended links.
- **In a browser:** open Replay, turn on lanes, move a player, save, make a reel and download it.
- **By eye, on a real game:** overlays stay on the players while the camera turns, on a laptop and on a phone.
- All test data is made up. Nothing from a real game enters the repository.

## Order of work

Two parts, each with its own plan, pull request and something to show:

1. **Watch:** the whole game's tracking, `VideoPlayer`, map, overlays and What if, without saving.
2. **Keep:** clips, saved What ifs and reels.

## Left to the builder

Colours and spacing within the app's style, the exact wording of messages, how windows are kept in memory, database
column types, and ffmpeg's settings, as long as a reel plays on an iPhone, on Android and on Windows.

## Later

The timeline for naming players, suggested moments, markers of recorded events, overlays in a saved video, and
freezing the offside line when a pass is played.
