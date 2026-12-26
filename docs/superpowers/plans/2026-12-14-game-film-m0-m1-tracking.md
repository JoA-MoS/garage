# Game Film M0–M1: Footage Check & Tracking Pipeline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local Python CLI that ingests XbotGo Falcon game files, tracks players and the ball on
the GPU, labels teams, finds the ball carrier, stores tracks for fast window reads, renders a plain
QA preview video, and measures quality against the spec's pass bar.

**Architecture:**

- `game_film` is a `uv`-managed Python package under `apps/game-film/pipeline`, exposed as a Typer
  CLI and wrapped by Nx `run-commands` targets.
- FFmpeg/ffprobe handle video I/O.
- Ultralytics YOLO detects; Roboflow `supervision` (ByteTrack) tracks.
- Team, ball and carrier logic are pure functions over per-frame records, so they test without
  video.
- Tracks are written to Parquet.

**Tech Stack:** Python 3.12, uv, Typer, pydantic v2, numpy, scikit-learn (KMeans), opencv-python,
supervision, ultralytics, PyTorch (CUDA 12.8+ wheels for the RTX 5080), pyarrow, pytest, ruff,
FFmpeg.

**Spec:** `docs/superpowers/specs/2026-12-14-game-film-auto-highlight-design.md`. This plan covers
**M0 and M1 only**. M2 (Remotion renderer) and M3 (editor) get their own plans after M1's quality
results.

## Global Constraints

- **Where it runs:** locally in WSL Ubuntu. No cloud services, no AWS cost.
- **Data root:** `~/game-film-data/<game-slug>/`, overridable with env `GAME_FILM_DATA`. Data is
  never committed.
- **Footage:** Falcon MP4, 4K 30 fps (2K/1080p possible). The codec is unverified (H.264 or HEVC);
  every decode path must handle both.
- **Split games:** a game may arrive as several files. Files that don't join seamlessly become
  **ordered segments on one wall-clock timeline, gaps kept**. Segments with a different
  resolution or codec are re-encoded to match. Ingest refuses only files it can't decode.
- **Track identity** only needs to hold within a clip window (about 10–20 s).
- **Team values:** `us` | `them` | `official` | `unknown`. Object classes: `player` |
  `goalkeeper` | `referee` | `ball`.
- **Ball:** short gaps are interpolated and flagged `interpolated=True`; long gaps are dropped,
  not guessed.
- **Carrier:** the player whose feet (bottom-centre of their box) are nearest the ball, within a
  threshold, smoothed over a few frames.
- **M1 pass bar** (about 50 sampled open-play moments):
  - ball found ≥ 70% of open-play frames
  - team label correct ≥ 95%
  - carrier correct ≥ 85%
- **Escalation if the bar is missed:**
  1. tune resolution and tiling
  2. a pre-trained soccer-specific model or public soccer dataset
  3. coach-labelled frames, only with the coach's OK
- **Processing time target:** a full game in under about 30 min on the RTX 5080 (measured, not
  promised).
- **Licensing:** Ultralytics is AGPL-3.0. Note it in the README.
- **Nx:** `apps/game-film/project.json` uses `nx:run-commands`. The repo's lint-staged runs
  `nx affected:lint --fix`, so the `lint` target must accept a trailing `--fix`.

## Review Focus

1. **HEVC source files.** Probe, ingest and the proxy build must work on H.265 input. Owned by
   Task 3: an HEVC fixture test.
2. **Paths with spaces under `/mnt/c/...`** (Windows copies of Falcon files) must ingest. Owned by
   Task 3: a fixture path with spaces.
3. **Re-running ingest or track on an existing slug** must refuse rather than silently clobber,
   unless `--force` is passed. Owned by Tasks 3 and 8.
4. **Frames with no players and/or no ball** (camera pointed at the sky, the crowd, or a
   stoppage) must not crash any stage, and must yield no carrier. Owned by Tasks 6 and 8.
5. **A full-length game** must stream frames: memory must not grow with game length. Owned by
   Task 8: the orchestrator consumes a generator; the test asserts the detector is called lazily
   in batches.

---

## File Structure

```
apps/game-film/
  README.md                         # setup (ffmpeg, uv, CUDA torch), commands, M0/M1 findings, licensing
  project.json                      # Nx targets: test, lint, ingest, probe, track, confirm-teams, preview, qc, qc-report
  pipeline/
    pyproject.toml                  # package game_film, entry point `game-film`
    .gitignore                      # .venv, __pycache__, .pytest_cache
    src/game_film/
      __init__.py
      cli.py                        # Typer app; thin wiring only
      paths.py                      # data root + per-game paths
      models.py                     # pydantic: SourceInfo, Segment, GameMeta, Detection, TrackRow
      media.py                      # ffprobe/ffmpeg subprocess wrappers
      ingest.py                     # ordering, segment planning, ingest()
      detect.py                     # Detector protocol + UltralyticsDetector
      tracking.py                   # PlayerTracker (ByteTrack) + pick_ball()
      teams.py                      # torso features, clustering, voting, contact sheet, confirm
      ball.py                       # ball gap interpolation + jump rejection
      carrier.py                    # carrier assignment + smoothing
      store.py                      # Parquet write + window read
      track.py                      # orchestration of a full game
      preview.py                    # QA video render
      qc.py                         # sampling + scoring against the pass bar
    tests/
      conftest.py                   # synthetic video fixtures via ffmpeg testsrc (skip if ffmpeg missing)
      test_*.py                     # one per module
```

---

### Task 1: Scaffold the package, CLI and Nx project

**Files:**

- Create: `apps/game-film/project.json`, `apps/game-film/README.md`
- Create: `apps/game-film/pipeline/pyproject.toml`, `apps/game-film/pipeline/.gitignore`
- Create: `apps/game-film/pipeline/src/game_film/{__init__,cli,paths}.py`
- Test: `apps/game-film/pipeline/tests/test_cli.py`, `apps/game-film/pipeline/tests/test_paths.py`

**Interfaces:**

- Produces:
  - `cli.app: typer.Typer`; console script `game-film = game_film.cli:app`
  - `paths.data_root() -> Path`: env `GAME_FILM_DATA`, else `~/game-film-data`
  - `paths.GamePaths(slug: str)` with properties:
    - `root`, `meta` (`game.json`), `segments_dir` (`segments/`)
    - `tracks` (`tracks.parquet`), `preview` (`preview.mp4`)
    - `teams_sheet` (`teams.jpg`), `qc_dir` (`qc/`)
  - `GamePaths.segment(i: int) -> Path` (`segments/{i:03d}.mp4`) and
    `GamePaths.proxy(i: int) -> Path` (`segments/{i:03d}.proxy.mp4`)

- [ ] **Step 1: Write failing tests.**
  - `test_help_lists_commands`: `CliRunner().invoke(app, ["--help"])` exits 0.
  - `test_data_root_env_override`: with `GAME_FILM_DATA=/x` set, `data_root() == Path("/x")`.
  - `test_game_paths_layout`: `GamePaths("g1").proxy(2).name == "002.proxy.mp4"`.
- [ ] **Step 2:** `cd apps/game-film/pipeline && uv run pytest -q`. Expected: FAIL (import error).
- [ ] **Step 3: Implement.**
  - `pyproject.toml` has deps: typer, pydantic>=2, numpy, opencv-python, scikit-learn, pyarrow,
    supervision, ultralytics, torch, torchvision.
  - Dev deps: pytest, ruff.
  - Configure torch from the PyTorch CUDA 12.8 index via `[tool.uv.sources]` + `[[tool.uv.index]]`.
    The RTX 5080 (Blackwell) needs cu128 or newer.
  - Add `[tool.pytest.ini_options] markers = ["gpu: needs CUDA", "ffmpeg: needs ffmpeg"]`.
  - Nx targets:
    - `test`: `uv run pytest -m 'not gpu'`
    - `lint`: `uv run ruff check .` (forwards `--fix`)
    - one target per CLI command: `uv run game-film <cmd>`, `cwd: apps/game-film/pipeline`,
      `forwardAllArgs: true`
- [ ] **Step 4:** `uv sync && uv run pytest -q`, then `pnpm nx run game-film:test` and
      `pnpm nx run game-film:lint`. Expected: all pass.
- [ ] **Step 5:** README setup section. Cover:
  - `sudo apt install ffmpeg`
  - `uv sync`
  - verifying CUDA: `uv run python -c "import torch;print(torch.cuda.is_available(), torch.cuda.get_device_name())"`
  - the AGPL note
- [ ] **Step 6:** Commit `feat(game-film): scaffold tracking pipeline package`.

### Task 2: Media probing and models

**Files:**

- Create: `src/game_film/models.py`, `src/game_film/media.py`, `tests/conftest.py`
- Test: `tests/test_media.py`

**Interfaces:**

- Produces:
  - `SourceInfo` (pydantic): `path: Path`, `codec: str`, `width: int`, `height: int`,
    `fps: float`, `duration: float`, `creation_time: datetime | None`
  - `media.probe(path: Path) -> SourceInfo`: `ffprobe -v error -print_format json -show_streams
-show_format`. `creation_time` comes from format tags. fps is parsed from `avg_frame_rate`
    (for example `"30000/1001"`).
  - `media.MediaError(Exception)`: raised when ffprobe fails or finds no video stream.
  - `media.run_ffmpeg(args: list[str]) -> None`: runs `ffmpeg -y -v error …`; raises `MediaError`
    with stderr on a non-zero exit.
  - conftest fixture `make_video(tmp_path)`: returns
    `make(name, seconds=2, size="640x360", fps=30, codec="libx264", creation_time=None) -> Path`
    built from `testsrc2`. Skip with `pytest.mark.ffmpeg` if `shutil.which("ffmpeg")` is None.

- [ ] **Step 1: Failing tests.**
  - `test_probe_h264`: `codec=="h264"`, `(640,360)`, `fps==30`, `duration≈2±0.1`.
  - `test_probe_hevc`: made with `codec="libx265"` → `codec=="hevc"`.
  - `test_probe_creation_time`: set through `-metadata creation_time=2026-12-01T10:00:00Z`.
  - `test_probe_rejects_non_video`: a text file → `MediaError`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `probe`, `run_ffmpeg`, and the models.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): ffprobe-based media probing`.

### Task 3: Ingest: ordering, segment timeline, proxies, `probe` and `ingest` commands

**Files:**

- Create: `src/game_film/ingest.py`
- Modify: `src/game_film/models.py`, `src/game_film/cli.py`
- Test: `tests/test_ingest.py`

**Interfaces:**

- Consumes: `probe`, `run_ffmpeg`, `GamePaths`.
- Produces:
  - `Segment`: `index: int`, `sources: list[Path]`, `start: float` (seconds on the game
    timeline), `duration: float`, `reencoded: bool`
  - `GameMeta`: `slug`, `created: datetime`, `fps: float`, `width: int`, `height: int`,
    `codec: str`, `segments: list[Segment]`, `us_cluster: int | None = None`.
    `GameMeta.load(paths)` / `.save(paths)` work against `game.json`.
  - `ingest.order_sources(infos: list[SourceInfo]) -> list[SourceInfo]`: by `creation_time`;
    ties and `None` fall back to natural filename order.
  - `ingest.plan_segments(infos: list[SourceInfo], join_tolerance: float = 1.0) -> list[Segment]`
  - `ingest.ingest(files: list[Path], slug: str, force: bool = False) -> GameMeta`
  - `cli`:
    - `game-film probe FILES...` prints a table of `SourceInfo` and the planned segments. This
      is the M0 command.
    - `game-film ingest FILES... --name SLUG [--force]`

**plan_segments rule:**

- Consecutive files join into one segment when:
  - their codec, resolution and fps match the first file's, and
  - `next.creation_time - (prev.creation_time + prev.duration)` is within `±join_tolerance`
    seconds, or either `creation_time` is None.
- Otherwise a new segment starts at
  `segment[0].start + (next.creation_time - first.creation_time)` (wall-clock, gap kept).
- A file whose codec, resolution or fps differs from the first file's is marked
  `reencoded=True`.

- [ ] **Step 1: Failing tests (pure, with synthetic `SourceInfo`).**
  - `test_order_by_creation_then_name`: files named `b.mp4`/`a.mp4`; also the case with no times
    (`clip10` sorts after `clip2`).
  - `test_contiguous_files_join`: three 600 s files with back-to-back times → 1 segment, start 0,
    duration 1800.
  - `test_halftime_gap_kept`: two 1500 s files with the second starting 600 s after the first
    ends → 2 segments, second `start == 2100`.
  - `test_resolution_change_marks_reencode`: the second file is 1920×1080 against a 4K first →
    `reencoded=True`.
- [ ] **Step 2: Failing tests (ffmpeg integration).**
  - `test_ingest_writes_segments_and_proxies`: two 2 s H.264 clips → `segments/000.mp4`
    (duration ≈ 4) and `000.proxy.mp4` (height 1080, codec h264); `game.json` round-trips.
  - `test_ingest_hevc_source`: HEVC input → proxy codec `h264`.
  - `test_ingest_path_with_spaces`: source under `tmp_path/"My Games"/"falcon 1.mp4"` works.
  - `test_ingest_refuses_existing_slug`: a second run raises `FileExistsError`; `force=True`
    succeeds.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - **Joined segments:** FFmpeg concat demuxer (`-f concat -safe 0`, list file with
    single-quote-escaped paths) with `-c copy`.
  - **Re-encoded files:** first encode to the first file's codec, resolution and fps (`libx264`
    or `libx265`, `-crf 18`), then concat.
  - **Proxy:** `-vf scale=-2:1080 -c:v libx264 -preset veryfast -crf 23 -g 30 -c:a aac`.
  - **Writing:** write into `root.tmp/`, then rename to `root` (so a crash never leaves a
    half-ingested game).
- [ ] **Step 5:** Run all tests. Expected: PASS.
- [ ] **Step 6:** Commit `feat(game-film): ingest Falcon files into segmented game timeline`.

### Task 4: M0 footage check (manual, needs real Falcon files)

**Files:** Modify `apps/game-film/README.md` (a "Falcon footage findings" section).

- [ ] **Step 1:** Copy one real game's files into WSL (for example `~/falcon-raw/<game>/`), then
      run `pnpm nx run game-film:probe ~/falcon-raw/<game>/*.mp4`.
- [ ] **Step 2:** Record in the README:
  - codec, resolution and fps
  - file count, typical file length and naming
  - whether creation times are present
  - planned segments (contiguous or not)
  - how the files came off the device
- [ ] **Step 3:** `pnpm nx run game-film:ingest ~/falcon-raw/<game>/*.mp4 --name <slug>`.
      Record the wall time and the proxy size. Play `000.proxy.mp4` to confirm it's correct.
- [ ] **Step 4:** If the findings contradict Global Constraints (for example audio-only
      segments, or variable frame rate), stop and report before Task 5.
- [ ] **Step 5:** Commit `docs(game-film): record Falcon footage findings`.

_If no real footage is available yet, skip this task. Continue with Tasks 5–10 using any public
soccer match clip ingested the same way, and return here when footage arrives._

### Task 5: Detection and tracking

**Files:**

- Create: `src/game_film/detect.py`, `src/game_film/tracking.py`
- Modify: `src/game_film/models.py`
- Test: `tests/test_detect.py`, `tests/test_tracking.py`

**Interfaces:**

- Produces:
  - `Detection` (pydantic or dataclass): `cls: Literal["player","goalkeeper","referee","ball"]`,
    `xyxy: tuple[float,float,float,float]`, `conf: float`
  - `detect.Detector` (Protocol): `detect_batch(frames: list[np.ndarray]) -> list[list[Detection]]`
  - `detect.UltralyticsDetector(model: str = DEFAULT_MODEL, imgsz: int = 1280,
conf_player: float = 0.3, conf_ball: float = 0.15, device: str = "cuda:0")` - maps COCO `person` → `player` and `sports ball` → `ball`; drops other classes - `DEFAULT_MODEL` is a module constant naming the current Ultralytics COCO detection weights;
    record the choice in the README
  - `detect.map_classes(names: dict[int,str], cls_ids, boxes, confs, conf_player, conf_ball) -> list[Detection]`
    is the pure mapping, unit-tested without a GPU.
  - `tracking.PlayerTracker()` wraps `supervision.ByteTrack`. It has
    `update(dets: list[Detection], frame_idx: int) -> list[tuple[int, Detection]]` (track_id,
    detection), for non-ball classes only.
  - `tracking.pick_ball(dets: list[Detection], prev: tuple[float,float] | None, max_jump_px: float = 200) -> Detection | None`
    returns the highest-confidence ball detection. If `prev` is set, it prefers candidates within
    `max_jump_px` of it.

- [ ] **Step 1: Failing tests.**
  - `test_map_classes_keeps_person_and_ball_only`.
  - `test_map_classes_applies_per_class_conf`: a ball at 0.2 is kept; a player at 0.2 is dropped.
  - `test_tracker_keeps_id_for_linear_motion`: one box moving 5 px per frame for 30 frames → a
    single track id.
  - `test_pick_ball_prefers_near_previous`.
  - `test_pick_ball_none_when_empty`.
  - `@pytest.mark.gpu test_ultralytics_detects_on_sample_frame`: runs on a proxy frame and
    returns a list without error.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `detect_batch` calls `model.predict(frames, imgsz=…, half=True,
verbose=False)`.
- [ ] **Step 4:** Run (`-m 'not gpu'`, then `-m gpu` locally). Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): player/ball detection and player tracking`.

### Task 6: Ball cleanup and carrier

**Files:**

- Create: `src/game_film/ball.py`, `src/game_film/carrier.py`
- Test: `tests/test_ball.py`, `tests/test_carrier.py`

**Interfaces:**

- Produces:
  - `ball.BallPoint`: `frame: int`, `x: float`, `y: float`, `conf: float`, `interpolated: bool`
  - `ball.clean_ball(points: list[BallPoint], max_gap: int = 15, max_speed_px: float = 120) -> list[BallPoint]`
    1. Drop a point whose speed in px/frame from both of its neighbours exceeds `max_speed_px`
       (a single-frame spike).
    2. Linearly fill gaps of ≤ `max_gap` frames with `interpolated=True`.
    3. Leave longer gaps empty.
  - `carrier.feet(xyxy) -> tuple[float,float]`: bottom-centre of the box
  - `carrier.assign_carrier(players: list[tuple[int, Detection]], ball: BallPoint | None, max_dist_px: float = 60) -> int | None`:
    the nearest player's track_id by feet-to-ball distance, if within the limit; otherwise None
  - `carrier.smooth_carriers(raw: list[int | None], window: int = 5) -> list[int | None]`:
    each frame becomes the majority id in a centred window. A frame keeps `None` unless the
    majority is a single id with more than half the window.

- [ ] **Step 1: Failing tests.**
  - `test_fills_short_gap_flagged`: frames 0 and 10 present → 1..9 interpolated, values linear.
  - `test_long_gap_left_empty`: a gap of 40 → nothing filled.
  - `test_spike_removed`.
  - `test_assign_nearest_within_threshold`.
  - `test_assign_none_when_far`.
  - `test_assign_none_when_no_ball`.
  - `test_assign_none_when_no_players`.
  - `test_smoothing_removes_single_frame_flicker`: `[7,7,9,7,7] → all 7`.
  - `test_smoothing_none_majority`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): ball gap interpolation and carrier assignment`.

### Task 7: Team classification and confirmation

**Files:**

- Create: `src/game_film/teams.py`
- Modify: `src/game_film/cli.py`
- Test: `tests/test_teams.py`

**Interfaces:**

- Produces:
  - `teams.torso_feature(frame: np.ndarray, xyxy) -> np.ndarray | None`
    - crop the box's vertical 20–50% band and central 50% width
    - convert to HSV; mask grass (H within 35–85, S > 60)
    - return the mean Lab colour of the unmasked pixels (shape `(3,)`)
    - return None if fewer than 30 pixels remain
  - `teams.cluster(features: np.ndarray, k: int = 2) -> tuple[np.ndarray, KMeans]`: KMeans with a
    fixed `random_state`. Points whose distance to their centre exceeds the 95th percentile ×1.5
    get label `-1` (official/other).
  - `teams.vote(track_labels: dict[int, list[int]], min_votes: int = 5) -> dict[int, int]`:
    the majority cluster per track, or `-1` below `min_votes` or when the majority is ≤ 60%.
  - `teams.to_team(cluster_id: int, us_cluster: int | None) -> str`: maps to
    `us`/`them`/`official`/`unknown`. Returns `unknown` when `us_cluster` is None.
  - `teams.write_contact_sheet(samples: dict[int, list[np.ndarray]], path: Path) -> None`:
    one row per cluster, labelled `0`, `1`, `-1`, up to 8 crops each.
  - `cli`: `game-film confirm-teams SLUG --us {0|1}` sets `GameMeta.us_cluster`. If `--us` is
    omitted, it prints the contact-sheet path and prompts.

- [ ] **Step 1: Failing tests.**
  - `test_torso_feature_ignores_grass`: a synthetic red-shirt crop on a green background → Lab
    close to red.
  - `test_torso_feature_none_when_all_grass`.
  - `test_cluster_separates_two_kits`: 40 red-ish + 40 blue-ish features → two clean clusters.
  - `test_cluster_marks_outliers`: yellow referee features → `-1`.
  - `test_vote_majority_and_threshold`: `[0,0,0,1,0] → 0`; `[0,1,0,1,1,0] → -1`; 3 votes → `-1`.
  - `test_to_team_mapping_and_unknown`.
  - `test_confirm_teams_persists`: via CliRunner on a temp `game.json`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): jersey-colour team classification with confirmation`.

### Task 8: Tracks store and `track` orchestration

**Files:**

- Create: `src/game_film/store.py`, `src/game_film/track.py`
- Modify: `src/game_film/models.py`, `src/game_film/cli.py`
- Test: `tests/test_store.py`, `tests/test_track.py`

**Interfaces:**

- Consumes: Tasks 2, 3, 5, 6 and 7.
- Produces:
  - `TrackRow`: `segment: int`, `frame: int`, `t: float` (game-timeline seconds = segment.start +
    frame/fps), `track_id: int` (`-1` for the ball), `cls: str`, `x1, y1, x2, y2: float`
    (**source-resolution pixels**; proxy coordinates scaled by `width/proxy_width`),
    `conf: float`, `cluster: int`, `interpolated: bool`, `is_carrier: bool`
  - `store.write_tracks(path: Path, rows: Iterable[TrackRow]) -> None`: Parquet, sorted by `t`,
    row groups of about 9000 frames (5 min)
  - `store.read_window(path: Path, t0: float, t1: float) -> list[TrackRow]`: uses a pyarrow
    filter on `t` so only matching row groups are read
  - `track.run(slug: str, detector: Detector | None = None, batch: int = 16, force: bool = False,
progress: Callable[[int,int],None] | None = None) -> Path`: 1. For each segment, stream the proxy frames through a generator (`cv2.VideoCapture`). 2. Detect in batches; feed players to `PlayerTracker` (a new tracker per segment);
    `pick_ball`; collect `torso_feature` for at most 1 sample per track every 10 frames. 3. After all segments: `cluster` + `vote`; `clean_ball` per segment; `assign_carrier` +
    `smooth_carriers`. 4. Write `tracks.parquet` and `teams.jpg`. 5. Raises `FileExistsError` if `tracks.parquet` exists and `force` is False.
  - `cli`: `game-film track SLUG [--batch N] [--force]`, with a progress bar and a final summary
    (frames, ball-found %, wall time, fps).

  Team strings are **not** stored. `cluster` is stored, and `to_team(cluster, meta.us_cluster)` is
  applied at read time, so confirming teams after tracking needs no re-run.

- [ ] **Step 1: Failing tests.**
  - `test_store_roundtrip_and_window`: 3 synthetic minutes of rows → `read_window(60, 70)`
    returns only `60 ≤ t ≤ 70`, in order.
  - `test_track_with_fake_detector`: ingest a 2 s synthetic video. Run with a `FakeDetector` that
    emits two moving players and a ball beside player A. Monkeypatch `torso_feature` so the two
    players get fixed red and blue features. Assert:
    - the Parquet file exists
    - two player track ids exist
    - carrier rows point to player A
    - the ball rows are present
  - `test_track_streams_in_batches`: `FakeDetector` records the length of every
    `detect_batch` call; with 60 frames and `batch=16` → calls `[16,16,16,12]`, made lazily (the
    generator is not materialised).
  - `test_track_handles_empty_frames`: the fake emits nothing for frames 10–20 → no crash, no
    carrier on those frames.
  - `test_track_refuses_existing`: a second run without `force` raises.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): full-game tracking pipeline with Parquet store`.

### Task 9: QA preview video

**Files:**

- Create: `src/game_film/preview.py`
- Modify: `src/game_film/cli.py`
- Test: `tests/test_preview.py`

**Interfaces:**

- Consumes: `read_window`, `GameMeta`, `to_team`.
- Produces:
  - `preview.render(slug: str, start: float = 0, end: float | None = None, out: Path | None = None) -> Path`:
    reads proxy frames and draws with `supervision` annotators:
    - boxes coloured by team (us = blue, them = red, official = yellow, unknown = grey)
    - track id labels
    - ball as a white circle; dashed (or hollow) when `interpolated`
    - carrier as a thick green ellipse at the feet
    - top-left text: game time `mm:ss`, plus "ball: interpolated/missing"
  - Writes H.264 1080p through FFmpeg (frames piped to `ffmpeg -f rawvideo`).
  - `cli`: `game-film preview SLUG [--start S] [--end E]`.

- [ ] **Step 1: Failing test.** `test_preview_renders_window`: using Task 8's fake-tracked
      game, `render(slug, 0, 1)` produces an MP4 whose ffprobe duration is ≈1 s and height is 1080.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): QA preview rendering`.

### Task 10: Quality check against the pass bar

**Files:**

- Create: `src/game_film/qc.py`
- Modify: `src/game_film/cli.py`, `apps/game-film/README.md`
- Test: `tests/test_qc.py`

**Interfaces:**

- Produces:
  - `qc.PASS_BAR = {"ball_found": 0.70, "team_correct": 0.95, "carrier_correct": 0.85}`
  - `qc.ball_found_ratio(rows: list[TrackRow]) -> float`: the share of frames with a ball row,
    detected or interpolated, over all frames
  - `qc.sample(slug: str, n: int = 50, seed: int = 0) -> Path`
    - picks `n` random times, excluding the first/last 5 s of each segment
    - writes to `qc/` one annotated still per sample (as in the preview) plus `qc/marks.csv` with
      columns:
      - `sample, t, image`
      - `open_play` (blank)
      - `team_correct` (blank), `team_checked` (number of us/them players drawn)
      - `carrier_shown` (track id or blank), `carrier_correct` (blank)
  - `qc.score(slug: str) -> dict[str, float | bool]`. Reads the coach-filled `marks.csv` and
    computes, over rows marked `open_play=y`:
    - `team_correct` = Σcorrect / Σchecked
    - `carrier_correct` = share of rows with `carrier_correct=y` among those where a player
      clearly has the ball (`carrier_correct` not blank)
    - `ball_found` from the tracks of those sample windows (±2 s)
    - a `pass` flag per metric vs `PASS_BAR`
  - `cli`: `game-film qc SLUG [--n 50]` and `game-film qc-report SLUG`.

- [ ] **Step 1: Failing tests.**
  - `test_ball_found_ratio`.
  - `test_sample_writes_csv_and_images`: on the fake-tracked game with `n=5`.
  - `test_score_against_bar`: a hand-written `marks.csv` with known answers → the expected ratios
    and pass/fail flags; rows with `open_play=n` are ignored.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game-film): quality sampling and scoring against M1 pass bar`.

### Task 11: M1 run on real games (manual)

**Files:** Modify `apps/game-film/README.md` ("M1 results").

- [ ] **Step 1:** For 2–3 ingested games, run:
  - `pnpm nx run game-film:track <slug>`
  - `confirm-teams` (look at `teams.jpg`)
  - `preview <slug> --start 600 --end 720`
  - `qc <slug>`

  The coach fills in `marks.csv`. Then run `qc-report <slug>`.

- [ ] **Step 2:** Record per game: processing time and fps, ball-found %, team %, carrier %,
      pass/fail, and the notable failure types seen in the preview.
- [ ] **Step 3:** If any metric fails, write the next escalation step from Global Constraints into
      the README as a proposed follow-up. Don't implement it here.
- [ ] **Step 4:** Commit `docs(game-film): M1 tracking results on real footage`.
