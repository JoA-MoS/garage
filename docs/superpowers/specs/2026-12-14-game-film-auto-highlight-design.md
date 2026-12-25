# Game Film: Auto-Tracking & Highlight Clips — Design

**Date:** 2026-12-14
**Status:** Approved
**Domain:** new app `apps/game-film` (stands alone; links to soccer-stats later)

## Why

The coach records youth games with an **XbotGo Falcon** auto-follow camera. They want to send
players and parents short video clips with analysis drawn on top. The first teaching goal is
_what it means to be open_. Making those clips by hand is slow, so the software should do the
first pass: find and follow the players and ball, and draw the highlights. The coach then mostly
reviews and exports.

Inspiration: the whdan.vision reels, which show broadcast-football tracking with Python, YOLO
detection, OpenCV, player/ball tracking, team classification by jersey colour, and a radar view.
We borrow the tracking approach, not the broadcast setting. Our footage is a single panning
camera at youth games.

Longer term, the same tracking feeds **video-assisted stat tracking** in soccer-stats (goals,
assists, substitutions). That is out of scope here, but nothing in this design should block it.

## Goals

- **Minimal coach effort.** Per game: import files and confirm teams once. Per clip: pause at a
  moment, press Analyze, optionally add a caption, export. Target is under about a minute per clip.
- **Automatic tracking** of all visible players and the ball across a full game, on the coach's
  local GPU.
- **Automatic highlighting** at a chosen moment: team rings, ball marker, ball-carrier spotlight,
  neutral passing lanes from the carrier to teammates. All of it follows players while the video
  plays.
- **Clip structure:** lead-in → freeze with overlays animating in → play-on with overlays
  following players.
- **Standalone MP4 export** that plays anywhere (text, WhatsApp, email, Drive, Instagram), with
  phone-friendly presets.
- **Everything editable.** Overlays are data, not pixels, so any automatic choice can be
  corrected and re-exported.

## Non-goals (for now)

- Deciding whether a teammate is "open" (green/red lanes). Lanes are neutral in v1. The coach
  recolours them by clicking. The rule comes later, distilled from how the coach recolours clips.
- Finding moments automatically (shots, attacks, missed passes). Planned next; reuses the
  tracking data.
- Player identity (names/numbers). Tracking knows "our player #track-41", not "Sam". The coach
  can label a player on a clip.
- A top-down pitch map / radar. It needs reliable field lines, which youth fields often lack.
- Cloud upload, storage, sharing, or any AWS cost.
- Integration with soccer-stats games, events, or auth.

## Anti-goals (failure even if it "works")

- The coach spends longer fixing tracking than drawing by hand would take.
- Overlays that are confidently wrong (spotlight on the wrong player) with no quick fix.
  Low-confidence items should be hidden by default, not shown.
- Exports that need a special app or account to watch.
- A pipeline only the author can run. It must be a documented command or two.

## Constraints and known facts

- **Camera:** XbotGo Falcon. Records MP4 at 4K 30 fps (2K/1080p optional), per XbotGo's specs.
  The app's video-duration setting splits a game into **several consecutive files**. The camera
  **pans and zooms** to follow play.
  - **Unverified:** the codec (H.264 vs H.265/HEVC), whether the files are exactly contiguous,
    and how files come off the device (SD card, phone app export). **Milestone 0 settles these
    with a real game.**
- **Hardware:** a laptop with an NVIDIA RTX 5080 (16 GB), 16 CPU threads, about 23 GB RAM
  available to WSL. The GPU is confirmed visible inside WSL (Ubuntu). Python 3.12 is present.
  FFmpeg is **not** installed yet.
- **Where it runs:** WSL Ubuntu, locally. No cloud services.
- **Repo:** garage Nx monorepo (pnpm). New app under `apps/game-film`. This is the repo's first
  Python project.
- **Licensing to note** (personal coaching use is expected to be fine; confirm before any
  wider distribution):
  - Ultralytics YOLO is AGPL-3.0.
  - Remotion is free for individuals and companies of up to 3 people.

## Approaches considered

| Approach                                                                                                  | Trade-off                                                                                                                                                             | Decision                                                                    |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Manual telestration only** (freeze and draw by hand, no CV)                                             | Smallest build. But the coach does all the work, which contradicts "the coach isn't having to do a lot".                                                              | Rejected as the primary path. Manual edits survive as the correction layer. |
| **Python end to end** (CV plus OpenCV-drawn overlays rendered by FFmpeg)                                  | One language. But the overlays look crude, animation is painful, and there is no good interactive editor.                                                             | Used **only** for the milestone-1 quality preview.                          |
| **Python CV pipeline → tracking data → Remotion (React/TS) overlays → FFmpeg, with a local React editor** | Two languages. But each job uses the best tool: Python for CV, Remotion for precise animated overlays that look the same in preview and export, FFmpeg for video I/O. | **Chosen.**                                                                 |
| Browser-only (WebCodecs) or a separate desktop app                                                        | Weak with 4K/HEVC in-browser; a desktop app duplicates the editor work.                                                                                               | Rejected.                                                                   |

Local-first storage was chosen over uploading games to the cloud: it is cheap, fast, and adds
no AWS cost. Cloud upload can be added later without redesign, because tracking data and clip
specs are files.

## Architecture

```
Falcon MP4s ──► [1] ingest ──► game.mp4 (stream-copied, original quality)
                              └► proxy.mp4 (1080p H.264, short GOP, for scrubbing/analysis)
                                   │
                                   ▼
                    [2] track (Python, GPU)
                    detect players + ball → track IDs → team labels → ball interpolation
                                   │
                                   ▼
                    tracks store (per game) + preview.mp4 (plain annotated, QA)
                                   │
          coach picks moment ──────┤
                                   ▼
                    [3] clip spec (JSON) ◄── defaults generated by "Analyze", edited by coach
                                   │
                                   ▼
                    [4] render (Remotion + FFmpeg) ──► clip.mp4 (standalone)
```

### Data on disk (never committed)

One folder per game under a configurable root. The default is `~/game-film-data/`, which lives
**inside the WSL filesystem**. Reading large files across `/mnt/c` is slow, so ingest copies the
footage in.

```
~/game-film-data/<game-slug>/
  game.json        # metadata: source files, fps, resolution, codec, offsets, team colours
  game.mp4         # contiguous full game (stream copy)
  proxy.mp4        # 1080p analysis/scrub copy
  tracks.*         # tracking output (format: builder's call, see below)
  preview.mp4      # milestone-1 QA video
  clips/<clip-id>.json   # clip specs
  exports/<clip-id>.mp4  # rendered clips
```

### Core data contracts

**Tracks.** For each frame: each detection's `track_id`, `class` (player / goalkeeper / referee
/ ball), bounding box in source pixel coordinates, confidence, `team` (`us` / `them` /
`official` / `unknown`), and an `interpolated` flag for the ball.

A full game is about 108k frames × ~20 objects, which is too large to hand to a browser whole.
So the store must support **fast reads of a time window** (about 10–20 s). Parquet, SQLite, or
chunked JSON are all acceptable; this is the builder's call.

**Clip spec** (the contract between Analyze, the editor, and the renderer). JSON with:

- `game`, `sourceStart`, `sourceEnd` (seconds on the game timeline), `freezeAt`, `freezeDuration`
- `subjects[]`: the clip's **logical players**, each `{subjectId, trackIds[], team, label?,
hidden}`. Overlays refer to subjects, never to raw track IDs. Tracks often break up or swap
  inside a clip window on panning footage. A subject owning several track IDs is how the coach
  stitches "these are the same player". Reassigning a track to another subject fixes a swap.
  _(Design call, from the builder review.)_
- `carrierSubjectId`, plus `lanes[]` of `{fromSubjectId, toSubjectId, colour: neutral|green|red,
hidden}`
- the ball marker on/off, spotlight on/off and dim amount
- `captions[]` of `{text, at, duration, position}`
- `output`: preset (`1080p-landscape` default, `1080p-vertical`, `720p-small`, `4k`) and filename
- A **frozen copy of the track data** for the clip window, so a clip renders identically even if
  the game is re-tracked later

## Milestones

Each milestone is usable on its own. Milestone 1 is the riskiest, so it comes first.

### M0 — Footage check (small, do first)

**Dependency:** real Falcon game files from the coach (ideally 2–3 games). Without them, M1 can be
built against public soccer footage, but M0 and the M1 quality check stay open.

Copy one real Falcon game into WSL. Record codec, resolution, fps, file count and naming, and
whether the files join without gaps (`ffprobe`). Install FFmpeg (with NVENC if available) and
confirm decode/encode works on this footage. Record the findings in `apps/game-film/README.md`.

### M1 — Tracking pipeline (Python, `uv`)

CLI commands, wrapped as Nx targets:

- `game-film ingest <files…> --name <slug>`: orders the files by capture time/name, verifies
  continuity, stream-copies them into `game.mp4`, builds `proxy.mp4`, and writes `game.json`.
  - **If the files don't join seamlessly** (halftime stop, restart, format change), the game is
    stored as **ordered segments on one wall-clock timeline**. Real gaps are kept as gaps, not
    squashed, so "seconds on the game timeline" stays true to real elapsed time. That is what
    syncing to the soccer-stats game clock will need later.
  - Segments with a different resolution or codec are re-encoded to match.
  - Ingest refuses only files it can't decode.

  _(Design call.)_

- `game-film track <slug>`:
  - **Detection.** Start from an off-the-shelf detector (e.g. YOLO "person" + "sports ball").
    Move to a soccer-specific fine-tuned model only if M1 quality checks show the need. Small
    balls may need a higher analysis resolution or tiling than players do; measure on real
    footage.
  - **Tracking.** A multi-object tracker (e.g. ByteTrack via Roboflow `supervision`). IDs may
    fragment across occlusions and pans. That is **acceptable**, because identity only needs to
    hold within a clip window (about 10–20 s), not the whole game.
  - **Team classification.** Cluster torso colour or appearance features into two teams.
    Officials and goalkeepers are separate or outlier classes. Each track's team is decided by
    majority vote across its frames.
  - **Team confirmation.** The pipeline saves a contact sheet of sample players per cluster. The
    coach marks which cluster is "us" once per game (a CLI prompt in M1, a click in M3). That
    choice is saved in `game.json`.
  - **Ball.** Fill short detection gaps by interpolation (max gap: builder's call, flagged as
    interpolated). Drop long gaps rather than guess.
  - **Ball carrier** (computed per frame): the player whose feet (bottom-centre of the box) are
    nearest the ball, within a threshold. Smooth over a few frames to avoid flicker.
- `game-film preview <slug>`: writes `preview.mp4` with plain boxes, team colours, the ball and
  the carrier drawn using OpenCV/`supervision`, so tracking quality can be judged by eye.

**M1 quality check** (on 2–3 real games, recorded in the README):

- Share of frames with the ball found
- Team-label accuracy on a spot-check sample
- How often the carrier is wrong
- Processing time per game

A **target** is a full game tracked in under about 30 min on the RTX 5080; this is to be
measured, not promised.

**M1 pass bar** _(design call; revisit after the first real game)_. Measured on a spot-check of
about 50 randomly chosen open-play moments across the test games:

- ball found (detected or interpolated) in ≥ 70% of open-play frames
- team label correct for ≥ 95% of sampled players
- carrier correct in ≥ 85% of sampled moments where a player clearly has the ball

**If the bar is missed,** escalate in this order:

1. tune the analysis resolution and tiling
2. swap in a **pre-trained soccer-specific model or public soccer dataset** (for example the
   Roboflow football sets or SoccerNet)
3. only as a last resort, and only with the coach's OK, label a few hundred frames from their own
   games

Step 3 would be its own milestone.

### M2 — Highlight renderer (Remotion, TypeScript)

- `game-film render <slug> <clip-id>` turns a clip spec into an MP4.
- **Composition:** lead-in (source video with live overlays) → freeze (a still of `freezeAt`;
  overlays animate in: spotlight dim, carrier ring, lanes drawing out, captions) → play-on
  (source video, overlays following tracks).
- Overlays are SVG in **source-pixel coordinates scaled to the output**. Because the coordinates
  are per frame in image space, camera panning needs no special handling.
- **Vertical preset:** a 9:16 crop window centred on the carrier and nearby players, smoothed
  over time so it doesn't jitter.
- **Play-on overlays** _(coach decision)_: the spotlight **follows the ball** to each new
  carrier, and the lanes fade out over about 0.5 s once the ball leaves the original carrier.
  The clip spec therefore carries a per-frame carrier (subject) for the play-on window, taken
  from the frozen track data and correctable in the editor.
- **Audio** _(coach decision)_: keep the game audio during lead-in and play-on, and mute it
  during the freeze. Presets may offer "mute all".
- **Privacy** _(coach decision)_: no blurring of opponents or bystanders needed.
- **Lead-in overlays** _(design call)_: team rings and the ball marker only. The spotlight, the
  lanes and the dimming start at the freeze, so the freeze reads as "look here now".
- **Analyze when nobody clearly has the ball** (ball in the air) _(design call)_: snap to the
  nearest frame within ±1 s that has a carrier. If there is none, use the requested frame with
  rings only, and say so.
- **Analyze when the opponent has the ball** _(design call)_: spotlight their carrier, draw no
  lanes, and ring our players. Lanes are for our team's choices.
- Rendering from `game.mp4` (4K) or `proxy.mp4` is the builder's call, chosen for quality vs
  speed per preset.
- `game-film analyze <slug> --at <seconds>`: builds a **default clip spec**. Window = 3 s
  before to 3 s after; freeze at the moment; carrier = the computed carrier; lanes = carrier to
  each visible teammate, neutral; ring all visible players; hide low-confidence tracks.
- After M2, the coach can make clips from the command line, with no editor needed.

### M3 — Review editor (React, local)

- A local web app (Vite + React, Tailwind, following repo conventions) plus a small local API
  (Python, e.g. FastAPI, in the same app). The API serves game metadata, proxy video byte
  ranges, track windows, and clip specs, and triggers renders.
- Screens:
  - **game list**
  - **game view**: scrub the proxy, see the tracking overlay toggled on, the team-confirm prompt
    if it's pending, and an **Analyze** button at the current time
  - **clip editor**: Remotion Player preview of the spec; click a player to hide or show it,
    make it the carrier, or label it; **"same player"** joins two tracks into one subject;
    **"not this player"** splits off a swapped track; click a lane to cycle neutral → green → red → hidden; add
    or edit captions; drag the window and freeze points; choose a preset; **Export**, which
    shows progress, then the file location and a "show in folder" link
- Desktop layout is acceptable here. This tool is used at a laptop, an exception to the repo's
  mobile-first rule.

### Later (designed for, not built)

- **"Open" rule:** derive lane colour from defender distance to the lane and to the receiver,
  calibrated from the coach's manual recolours.
- **Find the moments:** candidate list from the tracking data (final-third entries, shots,
  turnovers).
- **soccer-stats link:** sync the video timeline to the game clock; game events become markers.
  This feeds video-assisted stats.
- Player identity, a pitch map, and cloud upload.

## Repo layout (proposal)

```
apps/game-film/
  README.md            # setup, commands, M0/M1 findings
  project.json         # Nx run-commands targets: ingest, track, preview, analyze, render, editor
  pipeline/            # Python (uv): pyproject.toml, src/game_film/…, tests/ (pytest)
  renderer/            # Remotion compositions + render entry (TypeScript)
  editor/              # Vite React editor (M3)
```

## Testing

- **Python unit tests (pytest)** for the pure logic: file ordering and continuity, team
  majority vote, ball-gap interpolation, carrier assignment and smoothing, default clip-spec
  generation, and time-window reads from the tracks store.
- **Renderer:** a test that renders a tiny synthetic clip (generated video plus hand-written
  tracks) and checks duration, resolution, and that it plays (`ffprobe`).
- **Real-footage quality checks** are manual and recorded in the README (M1 check). Large video
  fixtures are not committed.

## Left to the builder

- Detector model and weights, analysis resolution, tiling for the ball
- Tracker parameters; team-clustering features
- Tracks storage format
- Interpolation and carrier thresholds; smoothing windows
- Which source the renderer reads per preset; encoder settings, and whether NVENC is used
- Overlay visual styling (colours, stroke widths, animation timing), within "clear on a phone
  screen"
- How Nx invokes `uv` and Remotion
