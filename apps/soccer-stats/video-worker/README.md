# soccer-stats-video-worker

Turns the film of one game into data for the pages: who is where on the field, with which number,
and where the ball is. Everything runs on your own computer from one command, `film`.

- `apps/soccer-stats/video-worker`: the steps, the cache and the command line
- `libs/soccer-stats/film-vision`: whatever looks at pictures (FFmpeg, OpenCV, the models)
- `libs/soccer-stats/film-core`: everything else, without OpenCV or torch

## Setup

Needs Linux (WSL works) on x86_64, an NVIDIA graphics card and [uv](https://docs.astral.sh/uv/).
Tests and lint need no graphics card.

1. Install FFmpeg: `sudo apt install ffmpeg`
2. Install the Python packages from the root of the repository. This downloads several GB, among
   them PyTorch for CUDA 12.8, which cards as new as the RTX 50 series need.

   ```sh
   uv sync --all-packages --group gpu
   ```

3. Check the graphics card:

   ```sh
   uv run python -c "import torch; print(torch.cuda.is_available(), torch.cuda.get_device_name())"
   ```

The first run also downloads the models. After that no internet is needed. The reports that
Ultralytics sends about its use are turned off for these runs.

## Process a game

Games are kept in `$GAME_FILM_DATA` (default `~/game-film-data`), never in this repository:

```text
<game id>/<video files>          named in the settings, joined in that order
<game id>/settings.json          may be anywhere; the command gets its path
<game id>/artifacts/<step>/      the results, and done.json with warnings and measurements
```

`film schema` describes the settings. A small example:

```json
{
  "game_id": "2030-01-02-home-rivals",
  "sources": ["part-1.mp4", "part-2.mp4"],
  "us": { "display_name": "Zebras", "numbers": [4, 7, 23] },
  "them": { "display_name": "Yaks" },
  "clips": [{ "id": "first10", "label": "First 10 minutes", "start_s": 60, "length_s": 600 }]
}
```

Then run `uv run film run settings.json`. It goes as far as it can, and stops where it needs you:

1. **Field.** Enter `field` in the settings, as [below](#the-field).
2. **Colours.** Look at the picture the message names and say who wears what:
   `uv run film answer settings.json groups 0=us 1=them`.
3. **Halves**, only if they are not clear from the film:
   `uv run film answer settings.json halves 34:30 left`.

Run the same command again after each answer. Only what changed is done again.

### The field

Open `artifacts/panorama/panorama.jpg` in a program that shows the position of the pointer in pixels,
and write down where these points are. At least 6 are needed; the four corners and the ends of the
halfway line are best. Leave out a point you cannot see.

Near is the side of the field where the camera stands and far is the other side. Left and right are
as seen in the picture.

| Code   | Point                             |
| ------ | --------------------------------- |
| `c_nl` | near left corner                  |
| `c_nr` | near right corner                 |
| `c_fl` | far left corner                   |
| `c_fr` | far right corner                  |
| `h_n`  | near end of the halfway line      |
| `h_f`  | far end of the halfway line       |
| `spot` | centre spot                       |
| `gl_n` | left goal, foot of the near post  |
| `gl_f` | left goal, foot of the far post   |
| `gr_n` | right goal, foot of the near post |
| `gr_f` | right goal, foot of the far post  |

Then add `field` to the settings, like this one with made-up values:

```json
{
  "field": {
    "length_m": 70,
    "width_m": 45,
    "snap_lines": ["touchlines", "goal_lines"],
    "marks_panorama": "0123456789ab",
    "marks": {
      "c_nl": { "x": 94, "y": 341 },
      "c_nr": { "x": 1906, "y": 341 },
      "c_fl": { "x": 608, "y": 309 },
      "c_fr": { "x": 1392, "y": 309 },
      "h_n": { "x": 1000, "y": 593 },
      "h_f": { "x": 1000, "y": 317 },
      "gl_n": { "x": 393, "y": 327 },
      "gr_n": { "x": 1607, "y": 327 }
    }
  }
}
```

- `length_m` and `width_m` are in metres. Measure them on a satellite picture.
- `x` and `y` are pixels of `panorama.jpg` at its full size, `x` from the left edge and `y` from the
  top.
- `marks_panorama` is the `id` in `artifacts/panorama/panorama.json`. Marks belong to one panorama.
- `snap_lines` are the kinds of lines that are painted. The program follows the camera by them.

The kinds of lines are:

- `touchlines`: the two long sides
- `goal_lines`: the two short sides
- `halfway`: the halfway line
- `football_yards`: the lines of an American football field, every 5 yards along the length

The goal, the areas and the centre circle have the usual 9v9 sizes unless `boxes` says otherwise.

## Work for the website

`film work` takes its steps from the video API instead of a settings file, and sends back progress,
questions and results. The app has no film screen yet: to start runs and answer questions, use
`try-film` (see [the soccer-stats notes](../CLAUDE.md)).

Start it on the computer with the graphics card, in Linux. On Windows that means a WSL terminal, not
PowerShell. From the root of the repository:

```sh
pnpm nx setup soccer-stats-video-api      # once: makes the token both programs need
pnpm nx serve soccer-stats-video-worker
```

Nx reads the token from `apps/soccer-stats/video-worker/.env.local`. Without Nx, set the variables
yourself and use `uv run film work`:

| Variable             | What it is                                                                     |
| -------------------- | ------------------------------------------------------------------------------ |
| `VIDEO_WORKER_TOKEN` | The same as the video API's. It needs no other secret                          |
| `VIDEO_API_URL`      | The API's address, `http://localhost:3334/api/graphql` if not set              |
| `GAME_FILM_DATA`     | The folder with the games, the same one as the video API's; see Process a game |

- **Stop** it with Ctrl-C, or `kill` from another terminal. Within about 10 seconds it stops its
  steps, gives them back and exits with 0 (Nx then reports 130, its own code for Ctrl-C). A second
  Ctrl-C ends it at once; the steps are then offered again after a minute.
- **If the API is away**, it goes on working and tries again every 5 seconds. Finished results are
  kept on this computer, so nothing is made twice.
- **It runs** at most one step on the graphics card and one other at a time. While one of its steps
  runs, `film run` cannot work on the same game, and the other way round: it then tries again every
  30 seconds.
- **If a step fails**, the run says why. The details are in `artifacts/<step>/error.txt`.
- It exits with 1 if the API does not accept its token.

## Commands

All are used as `uv run film <command>`; `--help` explains each.

| Command                                    | What it does                                      |
| ------------------------------------------ | ------------------------------------------------- |
| `run SETTINGS`                             | Runs every step that is not up to date            |
| `run SETTINGS --until STEP`                | Stops after this step                             |
| `run SETTINGS --force STEP`                | Runs this step even if nothing changed            |
| `status SETTINGS`                          | Shows where each step stands and changes nothing  |
| `answer SETTINGS groups GROUP=MEANING ...` | Says who wears the colours of each group          |
| `answer SETTINGS groups --split GROUP`     | Cuts a group that holds two kits in two           |
| `answer SETTINGS groups --unsplit GROUP`   | Undoes the last split                             |
| `answer SETTINGS halves TIME left\|right`  | When half-time was, and the end we defended first |
| `answer SETTINGS halves none left\|right`  | The same if one half was filmed                   |
| `score SETTINGS`                           | Measures the first clip                           |
| `score SETTINGS --baseline FILE`           | Fails if anything is worse than these scores      |
| `score SETTINGS --truth FILE`              | Also compares with boxes labelled by eye          |
| `work`                                     | Works for the website, see above                  |
| `manifest`                                 | Prints the list of steps as JSON                  |
| `schema`                                   | Prints the JSON Schema of the settings            |

`run` exits with 0 when done, 1 after a failure, 2 when it needs an answer, and 130 when stopped
with Ctrl-C.

## What the pages read

The last step, `replay`, writes to `artifacts/replay`:

- `replay.json`: what holds for the whole game. The field, team names, colours, direction of attack,
  warnings, and the number of windows.
- `window-0000.json.gz` and so on: the game in pieces of 30 seconds. Every frame has people (`p`: X,
  Y, role, number, track, speed in X and Y, stretch), the ball (`b`), people last seen where the
  camera no longer looks (`g`) and the homography from metres to pixels (`H`), which is null where
  the camera's place was lost. All windows have the `made` of `replay.json`; if not, the step was
  run again in between.
- `clip-<clip id>.json`, one for each clip in the settings, with the same frames. `score` reads the
  first.
- `people.parquet`: the box, role and number of everybody in the whole game.

Three things to know:

- The ball is missing where it was not found. `b_src` says how each position is known.
- `track` is only a best guess at one person. Count something per player only by shirt number.
- `warnings` holds what every step warned about, for the page to show.

## Detection

The detector is `yolo26x`, for people at 1280 pixels and for the ball at 1920. It runs as a
half-precision TensorRT engine. The first run builds one for people and one for the ball, several
minutes each, and keeps them in `~/.cache/game-film/weights`. The file name has the model, batch,
shape and TensorRT version, so an upgrade builds a new one. An engine that does not load is built
again once. If that fails too, or TensorRT is missing, PyTorch does the work at half the speed with
the same boxes.

TensorRT stays at 10.x: version 11 makes half precision only through ModelOpt AutoCast, which needed
more than 23 GB of memory.

Why this model: smaller ones and smaller pictures miss too much. Measured on 2026-12-14 on 1792
frames of a real game, in batches of 16:

| Model and size       | Frames/s | People/frame | "Balls"/frame |
| -------------------- | -------: | -----------: | ------------: |
| yolo26x fp32 at 1280 |      5.6 |        15.34 |         1.092 |
| yolo26x fp16 at 1280 |     10.6 |        15.35 |         1.091 |
| yolo26x fp16 at 960  |     36.0 |        12.79 |         0.929 |
| yolo26l fp16 at 1280 |     38.2 |        14.36 |         3.493 |
| yolo26l fp16 at 960  |     73.9 |        12.00 |         3.306 |
| yolo26m fp16 at 1280 |     19.3 |        13.07 |         3.906 |

On 800 frames, PyTorch and TensorRT in turn gave 5.2 and 10.6 frames a second, with the same counts.
The laptop's graphics card was held at 33 W all this time, so compare speeds only with their
neighbours; the counts do not depend on it.

People are followed with ByteTrack from the `trackers` package; `supervision` no longer has it.

**People off the field** are found and followed like everybody else. The steps `halves` and `tracks`
leave nearly all of them out later, by where they are and how they move. The colour of the ground is
not used: it differs from field to field and across one picture, and a limit on it lost real
players.

## Results on three games

Three games on different fields, run with the same code and no `tuning`. Each game has its own
settings: the field, our numbers and the names of the colour groups. Game A is 73 minutes of film,
game B 68, game C 64. A and B were used while the rules were written. C came last, on 2026-12-24.
It showed two faults that were then repaired for every game: the camera's lens sits ahead of the
axis it turns on, and a keeper can be dressed like the referee. No number was adjusted to C.
"Before" is the prototype this replaces; it never ran on C.

`film score` measures the first clip, 10 minutes long. The last two rows compare boxes from the
whole game with labels made by eye: 147 in A and in B, 143 in C. The labels of C were made without
seeing the program's answer. The share of right numbers rests on few of them: 27, 22 and 26.

| Measure                            | A before |    A | B before |    B |    C |
| ---------------------------------- | -------: | ---: | -------: | ---: | ---: |
| Impossible jumps of people, %      |     0.11 | 0.13 |     3.24 | 0.08 | 0.05 |
| Impossible jumps of the ball, %    |     2.47 | 0.01 |     2.19 | 0.05 | 0.10 |
| Our players shown with a number, % |     21.4 | 20.6 |     21.6 | 24.3 | 21.9 |
| Opponents shown with a number, %   |     19.1 | 16.1 |     15.2 | 17.0 | 12.6 |
| Time one person is followed, s     |      122 |  158 |      228 |  192 |  240 |
| Frames with a ball, %              |     73.1 | 51.7 |     92.7 | 47.2 | 39.7 |
| Right team or role, %              |     82.3 | 98.0 |     97.3 | 98.0 | 95.8 |
| Right number where one is shown, % |      100 |  100 |      100 |  100 |  100 |

How far the painted lines are from where the camera step puts them, in the middle of all frames:
3.4 cm in A, 3.0 cm in B and 2.9 cm in C.

`film score --baseline` still reports four of these as worse, all accepted:

- **Frames with a ball**, games A and B. The prototype filled gaps with spare balls and guesses. On
  frames checked by eye, most of what was lost was wrong. Around 12 goals, in the frames where a
  person can see the ball, it is right in 82% before the goal and 89% after it, and wrong in 0.5%
  and 1.5%. Where a person cannot see it, the path sometimes follows something else.
- **Time followed**, game B. The prototype joined more tracks, but which ones depended on the order
  of its input.
- **Opponents with a number**, game A. Nobody had entered the opponents' numbers. With them entered
  it was 26.0% before the camera repair.

In C the ball is shown least. Of 12 frames without a ball picked at random from the clip, play had
stopped in 3, the detector missed a plainly visible ball in 1, and in 8 no ball could be seen in a
reduced picture. The six wrong roles in C: three opponents "not sure" or not shown, one opponent
lying down shown as ours, one of ours not shown, and one adult at the far line shown as ours.

### Time

On a laptop with an RTX 5080, in seconds. Steps that do not need each other run side by side.

| Step                                   |        A |       B |        C |
| -------------------------------------- | -------: | ------: | -------: |
| `prepare`                              |      428 |     458 |      504 |
| `people`                               |   2534\* |  3252\* |   7670\* |
| `panorama`                             |  247\*\* | 202\*\* |  219\*\* |
| `camera`                               | 1826\*\* | 817\*\* | 1693\*\* |
| `colours`                              |      278 |   191\* |      239 |
| `ball`                                 |     1817 |  5975\* |     1643 |
| `read_numbers`                         |      154 |     133 |      151 |
| Everything after the colours are named |       85 |      74 |       76 |

\* Windows went into standby during this step, which slows the graphics card down, so the time is
too long. Without that `ball` takes about 30 minutes for any game. Keep the computer awake during a
run.

\*\* Measured while other games were being processed at the same time.

Your own time comes on top: marking the field's points and naming the colours. It was not measured.

### Known problems

Seen on 88 frames spread over the goals of game A and 10 minutes of games A and B, and on the 150
labelled boxes and a few moments of game C. No film was watched from start to end. Some of these come
from checks of earlier versions and were not checked again with the last one.

- Somebody taking a throw-in from outside the line is not shown.
- A linesman in our colours is sometimes shown as one of our players when close to the camera.
- A keeper dressed like the referee is sometimes shown as the referee: in the second half of game C
  about 1 time in 9. The other way round, a player in game A whose shirt was read as the referee's is
  shown as the keeper for 16 seconds.
- A keeper in a crowd, as at a corner, is sometimes "not sure".
- One opponent of game B wears 8 and is shown as 18 for part of the game. Entering the opponents'
  numbers should prevent this if nobody wears 18; that is not tried yet.
- After a goal the ball can be shown where it is not: once on a cone for about 4 seconds, and three
  more times for a shorter time.
- One goal of the 12 has no ball on the path, another only wrong places after the goal. The
  detector's own file has it in both.

## Development

```sh
pnpm nx run-many -t lint test -p "soccer-stats-film-*" soccer-stats-video-worker
```

Tests marked `gpu` need the graphics card and those marked `local` need private files, so the
command leaves both out. `tests/test_whole_pipeline.py` runs everything on a made-up game.

Footage, rosters and names never belong in this public repository. Before each commit
`tools/film-checks/check_private.py` refuses, by their file names (CI does so too, for each commit):

- video, models and data files (such as `.mp4`, `.parquet` and `.npz`) and rosters
- pictures and `.csv` files inside the film projects
- whatever the pipeline writes, and the `settings.json` of a game; also any other `.json` file with
  what only those hold. Other apps may use the common names among these, such as `settings.json`

It looks for names of people only if this computer has a roster: a `.csv` file with the column `name`
at `$GAME_FILM_DATA/_private/roster*.csv`. Without one it says that names were not checked, and the
commit goes on. It reads the lines a commit adds and the paths of new files, but not what is in a
picture or another binary file, so look at what you commit yourself too.

`tools/film-checks/check_generic.py` runs with the lint of the three projects. It refuses paths of one
computer in the code and, if this computer has a list of them at
`$GAME_FILM_DATA/_private/generic_terms.txt`, names of teams and venues.

## Licence

AGPL-3.0, like the rest of this repository: see [LICENSE](../../../LICENSE). Ultralytics and its YOLO
weights, which the film projects use, are AGPL-3.0 too. Whoever shares a changed version, or lets
others use one over a network, must offer them its source under the same licence.
