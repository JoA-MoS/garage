# Film Screens: Upload, Live Pipeline and Questions — Design

**Date:** 2026-12-31
**Status:** Approved 2026-12-31. Both parts are built.
**Domain:** `soccer-stats`, milestone 3 of `2026-12-23-soccer-stats-video-design.md`, which stays the
authority for everything not said here

Items marked _(call)_ are the author's decisions, not the coach's. Challenge any of them.

## Why

Film can be processed from upload to result, but only from a terminal. The coach wants to **demonstrate** it as
a feature of the app: pick a game, upload its film, watch the pipeline work, and answer its questions there.

## Goals

1. A game goes from upload to a finished run without a terminal, apart from starting the app and the worker.
2. Every step shows what it does, how far it is, and a picture of what it made.
3. Each question is answered by pointing at pictures, in plain words, and can be changed afterwards.
4. A field is measured once, on a satellite photo inside the app, and then picked by name.

## Non-goals

- Watching tracked players, clips and the map: milestone 4. A finished run ends with its steps' pictures.
- Running film in the live app, or for other teams' coaches.
- Editing the opponent's shirt numbers, field line colours or tuning values.

## Anti-goals

- The live app downloads more, or the sideline tracker changes, because film exists.
- A place, a name or a key of a real account reaches the public repository.
- Invented progress or invented time remaining.
- The page suggests that something was saved, uploaded or answered when it was not.

## Constraints

- Film is off unless `VITE_FILM=true`, and a production build with it is refused. That stays.
- Only owners, managers and coaches of the video's team see film. The video API decides, not the page.
- `game.page.tsx` has nearly 3,000 lines and runs the sideline tracker. Film must not grow it.
- Changing a step's outputs or version makes its cached results useless: over an hour of work per game.
- Esri's imagery service needs an account's key, and its credit line must be visible on the map. Its free
  allowance is about 2 million map tiles a month, without a payment card (checked 2026-12-31). Tiles may not be
  stored or passed on. Tracing measurements from them is allowed by the layer's terms as Esri's staff describe
  them; read the current terms once more when the account is made.

## Approaches

**How a field gets its size**

| Approach                                | Trade-off                                                                                           | Decision           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------ |
| **Measure on Esri's photos in the app** | Sharp enough to click painted lines (about 0.2 m a pixel). Needs a free account; Esri sees the area | **Coach's choice** |
| Measure on US government photos (USGS)  | No account seen to be needed. About 1.6 m a pixel: lines can't be seen                              | Rejected           |
| Upload a screenshot with a known length | No map service. Fiddly, and a wrong known length spoils everything                                  | Rejected           |
| Type the size in, measured elsewhere    | Least work. The measuring happens outside the app                                                   | Kept as a fallback |

**Where the screens live** _(call)_

| Approach                                      | Trade-off                                                                                               | Decision   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------- |
| **A route of its own, in `ui/src/app/film/`** | Loaded only when opened. A test already guards folders of this name                                     | **Chosen** |
| A tab inside `game.page.tsx`                  | Grows the file that the sideline depends on                                                             | Rejected   |
| A library, `libs/soccer-stats/video-ui`       | What the December 23 design said. One app uses it, and the guard and the generated types are in the app | Rejected   |

## The screens

### Film tab

`/games/:gameId/film`. The game page shows a **Film** link beside its tabs only when film is on and the viewer is
on the staff of a team in the game. The page is loaded when opened.

```
 Film                                                   no film yet
 ┌───────────────────────────────────────────────────────────────┐
 │  Choose the game's video files                                │
 │  mp4, mov or mkv · several files are joined in this order     │
 │   1  GX010034.MP4   8.1 GB   ↑ ↓ ✕                            │
 │   2  GX020034.MP4   7.9 GB   ↑ ↓ ✕                            │
 │  [ Upload 16.0 GB ]                                           │
 └───────────────────────────────────────────────────────────────┘
```

- On the staff of both teams in a game? The page asks whose film it is.
- A lost connection continues by itself. After closing the page, choosing the same files again continues; the
  links needed for that stay on this device until the upload ends, at most 24 hours.
- Moving around the app keeps the upload going. Closing the window warns first.
- Too little disk space is said before anything is sent, with how much is needed.
- When the last file has arrived, processing starts by itself _(call)_. If the page was closed just then, a
  **Start processing** button does it.
- Several videos of a game are listed, the latest first. **Delete film** says that the film and all results go for
  good, and asks once more.

### Pipeline

```
 Running · 21 min so far                                   [ Cancel ]
 Prepare ✓ ─┬─ People ✓ ──┬─ Colours ✓ ─ Kits ⚠ needs you ─ Teams … ─ …
            ├─ Panorama ✓ ─── Field ✓ ──── Camera ▓▓▓░ 71%
            └─ Ball ▓▓░░ 48%
 ────────────────────────────────────────────────────────────────────
 Camera · Finds where the camera points at every moment.
 71% · about 5 min left                         [picture]
```

- Drawn from what the worker says: columns by what each step needs, joined by lines. No list of steps in the
  page. Drawn by hand with SVG, without a library _(call)_. On a phone it is a list.
- The states are told apart by a sign and a word, not by colour alone.
- **Needs you** opens by itself when nothing else is open, and the browser tab's title says so.
- A failed step shows its message and **Try again**, which begins a new run from that step.
- No worker for a minute: "Waiting for the processing computer", with the command that starts it.
- **Time left** appears only when a finished run exists to judge by: that step's seconds per minute of film,
  times this film's length. A reused step never counts.
- A lost live update shows "Reconnecting", and the last state stays visible.

### Pictures of the steps

`RunStep.pictures` gives signed links, as questions already have.

| Step                      | Picture                                         |
| ------------------------- | ----------------------------------------------- |
| Prepare                   | six frames spread over the game                 |
| People, Ball              | frames with what was found drawn on them        |
| Panorama, Field           | the panorama; the panorama with the field on it |
| Colours and kits          | the sheet of groups                             |
| Teams, halves and keepers | a frame with each person's side                 |
| Read and match numbers    | a sheet of shirts with the number read          |
| Tracks, ball path         | a minute drawn on a map of the field            |
| Camera                    | frames with the field's lines drawn on them     |
| Viewer data               | none                                            |

The worker makes them **after** a step has finished or was reused, apart from its outputs _(call)_. So no version
changes, earlier results get pictures too, and a picture that can't be made is a warning, never a failed step.
They show children: they stay in the video's folder, go when it is deleted, and are opened by signed links only.

### Questions

The page has its own words for each kind. The worker's message is shown only where it says what went wrong, and the
messages that name terminal commands change. An unknown kind says that this page can't answer it.

**Field.** First the field: pick a saved one or add one. Then the points, on the panorama:

- The page names one point at a time, and shows it on a small drawing of a field: "near left corner".
- Zoom and drag the picture; a magnifier follows the pointer. Arrow keys move the last point.
- **Can't see it** skips a point. At least six are needed; **Done** says how many are missing.
- It asks which lines are painted clearly, with touchlines, goal lines and halfway line chosen at first.
- If the field does not fit, the question comes back with the picture that shows it and the points as they were.
- The size of this field is too wide for a phone's screen: there it asks to open a laptop. Kits and halves work on a
  phone.

**Kits.** The sheet of groups, with a choice for each: our players, our keeper, their players, their keeper,
referee, ignore, mixed. Names offered by the worker are filled in. **These are two kinds of people** splits a group,
and the question returns in a moment with new groups; **Undo** joins them again.

**Halves.** Asked only when the pipeline isn't sure. The film plays beside it, beginning at the guessed time:
"Is this half-time?" with **Use this moment**, **Only one half was filmed**, and which end you defended first, left or
right as seen in the picture.

**Changing an answer.** A finished field, kits or halves step shows what was used and **Change**. It warns which
steps run again. Field and kits are asked again, filled in with the earlier answer. Halves are saved directly, because
a sure pipeline would not ask.

### Measuring a field

```
 New field            [ Street and town            ] [ Go ]
 ┌──────────────────────────────────────────┐  Click two points on each line
 │                                          │   ✓ one goal line
 │        satellite photo, zoom and drag    │   ✓ the other goal line
 │                                          │   → one touchline
 │                                          │     the other touchline  (hidden by trees)
 └──────────────── Powered by Esri | … ─────┘
 73.0 × 48.2 m                     Name [ Home field, 9v9 ]   [ Save ]
```

- The coach types the field's address, and never leaves the app _(asked for 2027-01-01; it was a non-goal before)_. The
  photo shows the streets around it. Clicking the field goes closer, and only then are its lines asked for. Other
  places with such an address are offered. Coordinates work in the same box.
- The size shows as soon as it can, in metres and yards. Length and width are the mean distances between opposite
  lines. If the far touchline is hidden, the centre spot stands in: twice its distance to the near one.
- It warns, without refusing, when opposite lines are more than 3° from parallel, when the corners are more than 3°
  from square, or when the size is unusual for the game's format.
- Several fields painted on one turf are separate saved fields, so the name should say which.
- **Type the size instead** is always there. It is the only way when no key is set.
- The map is drawn with Leaflet (BSD-2), loaded with this screen only _(call)_.
- Esri sees the address that is looked up, the area looked at and the computer's internet address. Nothing about the game or team is sent.

## Changes behind the screens

**Video API**

| Addition                                             | Notes                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `Venue`: team, name, length, width, box sizes, lines | `venues(teamId)`, `saveVenue`, `deleteVenue`. Same staff rule as film. Name unique per team |
| `RunStep.pictures`                                   | signed links                                                                                |
| `RunStep.expectedSeconds`                            | null without a finished run to judge by                                                     |
| `Video.duration`, `Video.film`                       | film length; a signed link to the joined film, once prepared                                |
| `askAgain(runId, stepId)`                            | for field and kits: takes that answer out of the settings and begins a run from that step   |

- Choosing a saved field **copies** its size into the game's settings. Changing or deleting a venue never changes a
  game.
- A venue holds a place, which can tell where children play. It is staff-only, never logged, and never in a test
  or example: those use made-up places.
- Box sizes start at the pipeline's defaults, which are for 9v9 _(call)_. For another format the page says so and lets
  the coach enter them.

**Worker:** pictures after each step, the film's length, and page-friendly messages.

**App:** `tus-js-client` and Leaflet, both only in the film chunk. Film is left out of the on-device offline cache.
The Esri key is `VITE_ESRI_KEY` in the git-ignored `.env.local`. A browser key can be read by whoever opens the
page, so the setup notes say to allow imagery and address search only, and only for this app's local address.

## What the coach does

Make a free ArcGIS Location Platform account, create the key and put it in the file. Needed only for the second part
below. The account's terms are the coach's to accept.

## Order of work

Each part is a pull request that leaves something usable.

1. **Film from start to finish:** the Film tab, upload, live pipeline, all three questions, changing answers. The
   field's size is typed in. Pictures only where the steps make them already: panorama, field and kits.
2. **The demo polish:** saved fields, measuring on the satellite photo, the other pictures, time left.

## Testing

- Component tests for every step state, each question, and the texts for failures.
- Measuring: a made-up field with known corners at several latitudes and angles comes back within 0.1%.
- The video API: venues and pictures refuse another team's coach, as every film query does.
- A browser test, with the fake worker, no GPU and no request to Esri: upload, answer all three questions, reach the
  end.
- The ordinary build holds no film code: a test looks for Leaflet and the upload library in it.
- One real game on the laptop, by the coach, without a terminal beyond the two start commands.

## Risks

| Risk                                                        | Response                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| Marking the panorama is harder in the app than in the spike | The coach tries it early in part 1, on a real panorama               |
| Photos are old, or trees hide the lines                     | Centre spot instead of the far touchline, or type the size           |
| A 16 GB upload from Windows into WSL is slow                | Measure in part 1 before polishing. It continues after interruptions |
| Esri changes its terms or allowance                         | Only the map uses it, and typing the size always works               |

## Left to the builder

Exact styling, following the app; layout of the drawn graph; picture sizes; how the page keeps an upload while moving
around; file names.
