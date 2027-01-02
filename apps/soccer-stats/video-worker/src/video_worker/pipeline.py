"""The real steps. Each is a thin wrapper around `film_core` and `film_vision`.

Heavy packages are imported inside the steps, so the list can be read without them.
"""

import gzip
import json
import uuid
from dataclasses import asdict, replace
from itertools import islice
from statistics import median

import numpy as np
import pandas as pd

from film_core.ball_path import choose_path, too_short_for_fixtures
from film_core.camera import Camera, place, place_error
from film_core.colour_groups import (
    Answered,
    GroupProposal,
    apply_answers,
    classify,
    propose_groups,
    recall_names,
)
from film_core.field import Field
from film_core.field_fit import FieldFit, FieldFitError, PanoMeta, fit_field
from film_core.halves import HalvesGuess, find_halves
from film_core.numbers import TEAM, TeamNumbers, score_numbers
from film_core.replay_data import (
    WINDOW_S,
    clip_data,
    frames_of,
    game_info,
    kit_colours,
    players_shown,
)
from film_core.schema import BALL_SOURCES, DET, FPS, ROLES, TEAMS, TRACKS
from film_core.settings import HalfSettings, LineColour
from film_core.stitch import build_tracks
from film_core.teams import assign_sides, keeper_presence, refine_roles
from film_core.track_split import split_tracks
from film_vision.ball import find_ball
from film_vision.camera_track import SMOOTHING, CameraSetup, CameraTrackError, track_camera
from film_vision.colours import cut_out, sample_colours
from film_vision.detect import BallDetector, DetectorError, PersonDetector, YoloDetector
from film_vision.ingest import prepare
from film_vision.media import MediaError
from film_vision.number_reader import NumberReaderError, read_digits
from film_vision.overlay import OverlayError, find_overlay
from film_vision.panorama import PanoramaError, build_panorama, sample_views
from film_vision.people import find_people
from film_vision.pictures import (
    draw_check,
    draw_groups,
    read_mask,
    read_picture,
    sample_line_colour,
    write_picture,
)
from video_worker import questions
from video_worker.steps import Step, StepContext, StepError


def _run_prepare(ctx: StepContext) -> None:
    try:
        info = prepare(ctx.sources(), ctx.output("video.mp4"), _reporter(ctx))
    except MediaError as error:
        raise StepError(str(error)) from error
    ctx.output("video.json").write_text(json.dumps(asdict(info), indent=1))
    ctx.measure(frames=info.frames, gaps=len(info.gaps))


def _run_people(ctx: StepContext) -> None:
    try:
        import ultralytics  # noqa: F401 - the detector uses it later

        import film_vision.tracking  # noqa: F401 - and so does find_people
    except ImportError as error:
        raise StepError("the packages of the gpu dependency group are not installed") from error
    detector = PersonDetector()
    try:
        people = find_people(
            ctx.input("video.mp4"), detector, _detector_reporter(ctx, detector, "people were")
        )
    except (MediaError, DetectorError) as error:
        raise StepError(str(error)) from error
    people.to_parquet(ctx.output("people.parquet"))
    ctx.measure(boxes=len(people), tracks=people.track_id.nunique())


def _run_panorama(ctx: StepContext) -> None:
    try:
        views = sample_views(ctx.input("video.mp4"), workers=ctx.workers)
        ctx.check_cancelled()
        mask = find_overlay(views.pictures)
        ctx.check_cancelled()
        picture, pano, quality = build_panorama(
            views, mask, workers=ctx.workers, report=_reporter(ctx)
        )
    except (MediaError, OverlayError, PanoramaError) as error:
        raise StepError(str(error)) from error
    write_picture(ctx.output("panorama.jpg"), picture)
    ctx.output("panorama.json").write_text(pano.model_dump_json(indent=1))
    write_picture(ctx.output("overlay.png"), mask)
    ctx.measure(**quality, masked=(mask == 0).mean())


def _run_field(ctx: StepContext) -> None:
    field = ctx.settings.field
    panorama = ctx.input("panorama.jpg")
    pano = PanoMeta.model_validate_json(ctx.input("panorama.json").read_text(encoding="utf-8"))

    def ask(message, picture=panorama):
        return questions.field_marks(ctx, message, picture, field, pano.id)

    if field is None:
        raise ask("Enter the field's length and width, and mark its points on the picture")
    if not field.marks:
        raise ask("Mark the field's points on the picture, the four corners first")
    if field.marks_panorama != pano.id:
        raise ask("The marks were made on another panorama. Mark the points again on this one")
    picture = read_picture(panorama)
    check = ctx.output("check.jpg")
    try:
        fit = fit_field(field, pano)
    except FieldFitError as error:
        write_picture(check, draw_check(picture, pano, field))
        raise ask(str(error), check) from error
    write_picture(check, draw_check(picture, pano, field, fit))
    if not (field.line_colour or field.snap_lines):
        raise ask(
            "The colour of the painted lines is not known, and no kinds of lines are chosen to "
            "take it from. Choose the kinds that are painted, or enter the colour",
            check,
        )
    colour = field.line_colour or sample_line_colour(picture, pano, fit, field)
    if colour is None:
        raise ask(
            "There is hardly any painted line where the marks put the field's lines. Check the "
            "marks and the field's length and width, or enter the lines' colour",
            check,
        )
    fit.save(ctx.output("fit.json"))
    ctx.output("line_colour.json").write_text(colour.model_dump_json(indent=1))
    errors = list(fit.error_deg.values())
    ctx.measure(median_error_deg=median(errors), max_error_deg=max(errors))


def _run_camera(ctx: StepContext) -> None:
    def text(name: str) -> str:
        return ctx.input(name).read_text(encoding="utf-8")

    setup = CameraSetup(
        pano=PanoMeta.model_validate_json(text("panorama.json")),
        fit=FieldFit.load(ctx.input("fit.json")),
        field=ctx.settings.field,
        colour=LineColour.model_validate_json(text("line_colour.json")),
        mask=read_mask(ctx.input("overlay.png")),
    )
    try:
        camera, quality = track_camera(
            ctx.input("video.mp4"), setup, parts=ctx.workers, on_progress=_reporter(ctx)
        )
    except (MediaError, CameraTrackError) as error:
        raise StepError(str(error)) from error
    camera.smoothed(*SMOOTHING).save(ctx.output("camera.npz"))
    ctx.measure(**quality.numbers)
    for text in quality.warnings:
        ctx.warn(text)


def _run_colours(ctx: StepContext) -> None:
    people = pd.read_parquet(ctx.input("people.parquet"))
    video = ctx.input("video.mp4")
    try:
        colours = sample_colours(video, people, workers=ctx.workers, on_progress=_reporter(ctx))
    except MediaError as error:
        raise StepError(str(error)) from error
    colours.to_parquet(ctx.output("colours.parquet"))
    ctx.measure(samples=len(colours))


RARE_GROUP = 0.01  # of the time; the coach need not name a group seen less


def _run_groups(ctx: StepContext) -> None:
    samples = pd.read_parquet(ctx.input("colours.parquet"))
    people = pd.read_parquet(ctx.input("people.parquet"))
    found = propose_groups(samples, people)
    if not found.groups:
        raise StepError("nobody is seen well enough to tell the shirts apart")
    ctx.check_cancelled()
    given = ctx.settings
    answered = apply_answers(found, given.groups, given.group_splits, given.groups_proposal)
    about = _about_groups(answered)
    names = {group.id: group.means for group in answered.named}
    if answered.outdated:
        names = recall_names(found, given.groups)
    sheet = ctx.output("groups.jpg")
    write_picture(sheet, _group_sheet(ctx, answered.proposal, people, names))
    if about["missing"]:
        message = "Say who wears the colours of each group on the picture"
        if answered.outdated:
            message = "The colour groups have changed since they were named. Name them again"
        raise questions.group_names(ctx, message, sheet, about, names)
    ctx.output("groups.json").write_text(json.dumps(about, indent=1))
    ctx.check_cancelled()
    sides = classify(samples, answered.proposal, answered.named)
    sides.to_parquet(ctx.output("sides.parquet"))
    ctx.measure(groups=len(about["groups"]), without_side=sides.means.isna().mean())


def _about_groups(answered: Answered) -> dict:
    """What `film answer` and the pages need to know about the groups."""
    proposal = answered.proposal
    named = {group.id for group in answered.named}
    return {
        "proposal": proposal.id,
        "chain": answered.chain,
        "splits": answered.splits,
        "groups": [
            {
                "id": group.id,
                "share": round(group.share, 4),
                "tracks": int((proposal.members == group.id).sum()),
                "centre": group.centre.round(3).tolist(),
            }
            for group in proposal.groups
        ],
        "missing": [g.id for g in proposal.groups if g.share > RARE_GROUP and g.id not in named],
    }


def _group_sheet(ctx: StepContext, proposal: GroupProposal, people: pd.DataFrame, names: dict):
    dets = [det for group in proposal.groups for det in group.example_dets]
    try:
        pictures = cut_out(ctx.input("video.mp4"), people, dets, workers=ctx.workers)
    except MediaError as error:
        raise StepError(str(error)) from error
    rows = []
    for group in proposal.groups:
        label = f"Group {group.id}: {group.share:.1%} of the time of people seen well"
        if group.id in names:
            label += f" ({names[group.id] or 'mixed'})"
        rows.append((label, [pictures[det] for det in group.example_dets]))
    return draw_groups(rows)


def _run_teams(ctx: StepContext) -> None:
    people = pd.read_parquet(ctx.input("people.parquet"))
    sides = pd.read_parquet(ctx.input("sides.parquet"))
    tracks = split_tracks(people, sides)
    ctx.check_cancelled()
    teams = assign_sides(tracks, sides)
    teams[list(TEAMS)].to_parquet(ctx.output("teams.parquet"))
    cuts = tracks.track_id.nunique() - people.track_id.nunique()
    ctx.measure(cuts=cuts, uncertain=(teams.role == "uncertain").mean())


SURE = 0.8  # agreement below which the coach is asked about half-time
LONG_BREAK = 300  # seconds; a guess is anywhere in the break
KEEPER_SEEN = 0.5  # of the time that players are at a goal


def _run_halves(ctx: StepContext) -> None:
    field = Field.of(ctx.settings.field)
    teams = pd.read_parquet(ctx.input("teams.parquet"))
    camera = Camera.load(ctx.input("camera.npz"))
    placed = place(teams, camera)
    placed = placed.join(place_error(placed, camera))
    ctx.check_cancelled()
    halves = _halves(ctx, placed[field.contains(placed.X, placed.Y)])
    ctx.check_cancelled()
    roles = refine_roles(placed, field, halves)
    roles[list(ROLES)].to_parquet(ctx.output("roles.parquet"))
    ctx.output("halves.json").write_text(json.dumps(asdict(halves), indent=1))
    for (half, end), seen in keeper_presence(roles, field, halves).items():
        if seen < KEEPER_SEEN:
            name = ("first", "second")[half - 1]
            ctx.warn(f"The keeper at the {end} goal is not found for most of the {name} half")
    minutes = roles.role.value_counts() / FPS / 60
    if halves.halftime_s is not None:
        ctx.measure(halftime_s=halves.halftime_s)
    ctx.measure(us_defends_left=halves.us_defends_first == "left")
    ctx.measure(
        agreement=halves.agreement, **{f"{role}_min": value for role, value in minutes.items()}
    )


def _halves(ctx: StepContext, on_field: pd.DataFrame) -> HalvesGuess:
    """What the coach said, or a guess if it is a good one."""
    given: HalfSettings = ctx.settings.halves
    guess = find_halves(on_field)
    sure = guess.agreement >= SURE
    if given.halftime_s is None and not given.one_half:
        if not sure:
            raise questions.halves(ctx, guess)
        end = given.us_defends_first or guess.us_defends_first
        if given.us_defends_first and guess.halftime_s is not None:
            ctx.warn("Half-time is not set, so the time when the teams seem to change ends is used")
        halves = replace(guess, us_defends_first=end)
    else:
        halves = HalvesGuess(given.halftime_s, given.us_defends_first, guess.agreement)
        if halves.us_defends_first is None:
            # With one half only, half-time comes after everything.
            at = np.inf if given.one_half else given.halftime_s
            halves = replace(find_halves(on_field, at), halftime_s=given.halftime_s)
            if halves.agreement < SURE:
                raise questions.halves(ctx, halves)
        if sure and given.one_half and guess.halftime_s is not None:
            ctx.warn("The film seems to show two halves, but the settings say one half only")
        elif sure and not given.one_half and guess.halftime_s is None:
            ctx.warn("The film seems to show one half only, but the settings give a half-time")
        elif sure and not given.one_half and abs(guess.halftime_s - given.halftime_s) > LONG_BREAK:
            ctx.warn("The teams seem to change ends at another time than the settings say")
    if sure and guess.us_defends_first != halves.us_defends_first:
        ctx.warn("The teams seem to defend the other ends than the settings say")
    return halves


def _run_read_numbers(ctx: StepContext) -> None:
    try:
        import pytorch_lightning  # noqa: F401 - the model's own code uses these
        import timm  # noqa: F401
        import torch  # noqa: F401
    except ImportError as error:
        raise StepError("the packages of the gpu dependency group are not installed") from error
    people = pd.read_parquet(ctx.input("people.parquet"))
    video = ctx.input("video.mp4")
    try:
        digits = read_digits(video, people, workers=ctx.workers, on_progress=_reporter(ctx))
    except (MediaError, NumberReaderError) as error:
        raise StepError(str(error)) from error
    digits.to_parquet(ctx.output("digits.parquet"))
    ctx.measure(boxes=digits[DET].nunique(), tracks=digits.track_id.nunique())


def _run_score_numbers(ctx: StepContext) -> None:
    digits = pd.read_parquet(ctx.input("digits.parquet"))
    columns = [DET, "role", "frame", "X", "Y", "lost"]
    roles = pd.read_parquet(ctx.input("roles.parquet"), columns=columns)
    numbers = {"us": ctx.settings.us.numbers, "them": ctx.settings.them.numbers}
    reads, decided = score_numbers(digits, roles, numbers)
    reads.to_parquet(ctx.output("reads.parquet"))
    teams = reads.side[reads.num.notna()].str.removesuffix("_gk")
    for team, how in decided.items():
        _warn_about_numbers(ctx, team, how)
        ctx.measure(
            **{
                team: (teams == team).sum(),
                f"{team}_typed": len(set(numbers[team])),
                f"{team}_found": len(how.used),
            }
        )
    if 1 in numbers["us"] or 1 in numbers["them"]:
        ctx.warn(
            "A player with the number 1 is never shown with it: an arm or a sash looks the same"
        )


def _warn_about_numbers(ctx: StepContext, team: str, how: TeamNumbers) -> None:
    """Says what the list lacks. It names only numbers read on the film, never those listed."""
    ours = team == "us"

    def names(numbers: list[int]) -> str:
        return ", ".join(map(str, numbers))

    if how.unlisted:
        ctx.warn(
            f"Read on the film on several of {'our' if ours else "the opponents'"} players' "
            f"tracks, but not on {'our' if ours else 'their'} list: {names(how.unlisted)}. No "
            "player is shown with it. Add it to the list if somebody wears it"
        )
    if how.typed:
        return
    text = f"{'Our' if ours else "The opponents'"} list of numbers is empty"
    if how.used:
        text += f". Read on the film and used: {names(how.used)}"
    else:
        text += ", and no number was read often enough to be sure"
    if how.unsure:
        text += f". Also read, but not sure: {names(how.unsure)}"
    more = "more of them can be shown" if how.used else "they can be shown"
    ctx.warn(f"{text}. Enter the numbers {'we' if ours else 'they'} wear, and {more}")


MANY = 0.1  # of the time that a team is seen; now and then somebody is found twice


def _run_tracks(ctx: StepContext) -> None:
    field, per_side = Field.of(ctx.settings.field), ctx.settings.players_on_field
    halves = json.loads(ctx.input("halves.json").read_text(encoding="utf-8"))
    tracks = build_tracks(
        pd.read_parquet(ctx.input("roles.parquet")),
        pd.read_parquet(ctx.input("reads.parquet")),
        field,
        tuple(Camera.load(ctx.input("camera.npz")).C),
        per_side,
        halftime_s=halves["halftime_s"],
        on_progress=_reporter(ctx),
    )
    tracks[list(TRACKS)].astype(TRACKS).to_parquet(ctx.output("tracks.parquet"))
    teams = tracks.role.map(TEAM)
    inside = field.contains(tracks.X, tracks.Y)
    for team, whose in (("us", "our team"), ("them", "the opponents")):
        own = tracks[teams == team]
        if own.empty:
            ctx.warn(f"No player of {whose} was found")
            continue
        at_once = tracks[(teams == team) & inside].groupby("frame").size()
        too_many = float((at_once > per_side).mean()) if len(at_once) else 0.0
        if too_many > MANY:
            ctx.warn(
                f"For {too_many:.0%} of the time more players of {whose} are found on the field "
                "than can play. Somebody else may wear the same colours, or the number of players "
                "in the settings is too low"
            )
        ctx.measure(
            **{
                f"{team}_people": own.track_id.nunique(),
                f"{team}_stretches": own.frag_id.nunique(),
                f"{team}_too_many": too_many,
                f"{team}_with_number": own.num.notna().mean(),
            }
        )


def _run_ball(ctx: StepContext) -> None:
    try:
        import ultralytics  # noqa: F401 - the detector uses it later
    except ImportError as error:
        raise StepError("the packages of the gpu dependency group are not installed") from error
    detector = BallDetector()
    report = _detector_reporter(ctx, detector, "the ball was")
    try:
        found = find_ball(ctx.input("video.mp4"), detector, on_progress=report)
    except (MediaError, DetectorError) as error:
        raise StepError(str(error)) from error
    found.to_parquet(ctx.output("candidates.parquet"))
    ctx.measure(candidates=len(found), frames_with_any=found.frame.nunique())


def _run_ball_path(ctx: StepContext) -> None:
    columns = ["frame", "track_id", "role", "X", "Y"]
    cands = pd.read_parquet(ctx.input("candidates.parquet"))
    path = choose_path(
        cands,
        pd.read_parquet(ctx.input("tracks.parquet"), columns=columns),
        Camera.load(ctx.input("camera.npz")),
        Field.of(ctx.settings.field),
        on_progress=_reporter(ctx),
    )
    path.to_parquet(ctx.output("ball_path.parquet"))
    if path.empty:
        ctx.warn("The ball was not found anywhere in the video")
    elif too_short_for_fixtures(cands):
        ctx.warn(
            "The film is too short to tell things that only look like a ball now and then, such as "
            "the wheels of a goal, from the ball. The path may jump to them"
        )
    minutes = path.src.value_counts() / FPS / 60
    ctx.measure(**{f"{src}_min": minutes.get(src, 0) for src in BALL_SOURCES})


def _run_replay(ctx: StepContext) -> None:
    given = ctx.settings
    tracks = pd.read_parquet(ctx.input("tracks.parquet"))
    boxes = tracks[["frame", "x1", "y1", "x2", "y2", "role"]]
    boxes.assign(num=tracks.num.fillna(0).astype("int64")).to_parquet(ctx.output("people.parquet"))
    cam = Camera.load(ctx.input("camera.npz"))
    shown = players_shown(tracks, cam, Field.of(given.field), given.players_on_field)
    ctx.check_cancelled()
    ball = pd.read_parquet(ctx.input("ball_path.parquet"))
    earlier = ctx.earlier_warnings()
    about = {
        "colours": kit_colours(tracks, pd.read_parquet(ctx.input("colours.parquet"))),
        "halves": HalvesGuess(**json.loads(ctx.input("halves.json").read_text(encoding="utf-8"))),
        "warnings": [
            {"step": step.label, "text": text}
            for step in PIPELINE
            for text in earlier.get(step.id, ())
        ],
    }
    count = json.loads(ctx.input("video.json").read_text(encoding="utf-8"))["frames"]
    made = uuid.uuid4().hex
    info = game_info(given, count=count, made=made, **about)
    parts = info["windows"] + len(given.clips)
    frames = frames_of(shown, ball, cam, given, 0, count)
    for index in range(info["windows"]):
        ctx.check_cancelled()
        window = {"made": made, "index": index, "frames": list(islice(frames, WINDOW_S * FPS))}
        packed = gzip.compress(_compact(window).encode(), compresslevel=6)
        ctx.output(f"window-{index:04}.json.gz").write_bytes(packed)
        ctx.progress(index + 1, parts)
    ctx.output("replay.json").write_text(_compact(info), encoding="utf-8")
    for number, clip in enumerate(given.clips, 1):
        ctx.check_cancelled()
        length = min(clip.length_s, count / FPS - clip.start_s)
        if length * FPS < 1:
            ctx.warn(f"Clip {number} in the settings starts after the end of the film")
        else:
            if length < clip.length_s - 1:
                ctx.warn(f"Clip {number} in the settings goes on after the end of the film")
            view = clip_data(shown, ball, cam, given, clip.start_s, length, **about)
            ctx.output(f"clip-{clip.id}.json").write_text(_compact(view), encoding="utf-8")
        ctx.progress(info["windows"] + number, parts)
    ctx.measure(
        windows=info["windows"],
        camera_lost_pct=100 * float(cam.lost_at(np.arange(count) / FPS).mean()) if count else 0,
        clips=len(given.clips),
        warnings=len(about["warnings"]),
    )


def _compact(data: dict) -> str:
    return json.dumps(data, separators=(",", ":"), allow_nan=False)


def _reporter(ctx: StepContext):
    def report(done: int, total: int) -> None:
        ctx.check_cancelled()
        ctx.progress(done, total)

    return report


def _detector_reporter(ctx: StepContext, detector: YoloDetector, what: str):
    """Also warns when the detector works without its fast engine."""
    tell = _reporter(ctx)

    def report(done: int, total: int) -> None:
        if detector.slow:
            ctx.warn(
                "The fast engine for the graphics card (TensorRT) is missing or does not work, so "
                f"{what} looked for in the slow way, which takes about twice as long. The result "
                "is as good"
            )
        tell(done, total)

    return report


PREPARE = Step(
    id="prepare",
    label="Prepare video",
    description="Joins the video files into one 1920x1080 video at 30 frames a second.",
    needs=(),
    outputs=("video.mp4", "video.json"),
    settings=("sources",),
    resource="gpu",
    version=1,
    run=_run_prepare,
)

PEOPLE = Step(
    id="people",
    label="Find people",
    description="Finds everybody in the picture and follows them from frame to frame.",
    needs=("prepare",),
    outputs=("people.parquet",),
    settings=(),
    resource="gpu",
    version=2,
    run=_run_people,
)

PANORAMA = Step(
    id="panorama",
    label="Build panorama",
    description="Joins frames from the whole game into one picture of the field without players.",
    needs=("prepare",),
    outputs=("panorama.jpg", "panorama.json", "overlay.png"),
    settings=(),
    resource="cpu",
    version=5,
    run=_run_panorama,
    pictures=("panorama.jpg",),
)

FIELD = Step(
    id="field",
    label="Place the field",
    description="Finds the camera's position from the field points marked on the panorama.",
    needs=("panorama",),
    outputs=("fit.json", "check.jpg", "line_colour.json"),
    settings=("field",),
    resource="cpu",
    version=1,
    run=_run_field,
    pictures=("check.jpg",),
)

CAMERA = Step(
    id="camera",
    label="Follow the camera",
    description="Finds where the camera points and how far it is zoomed in at every moment.",
    needs=("prepare", "panorama", "field"),
    outputs=("camera.npz",),
    settings=("field",),
    resource="cpu",
    version=1,
    run=_run_camera,
)

COLOURS = Step(
    id="colours",
    label="Read shirt colours",
    description="Reads the colours of everybody's shirt and socks three times a second.",
    needs=("prepare", "people"),
    outputs=("colours.parquet",),
    settings=(),
    resource="cpu",
    version=1,
    run=_run_colours,
)

GROUPS = Step(
    id="groups",
    label="Sort the kits",
    description="Sorts people into groups that wear the same colours and asks who they are.",
    needs=("prepare", "people", "colours"),
    outputs=("groups.json", "groups.jpg", "sides.parquet"),
    settings=("groups", "group_splits", "groups_proposal"),
    resource="cpu",
    version=2,
    run=_run_groups,
    pictures=("groups.jpg",),
)

TEAMS_STEP = Step(
    id="teams",
    label="Tell the teams apart",
    description="Cuts tracks that change from one person to another and gives each a side.",
    needs=("people", "colours", "groups"),
    outputs=("teams.parquet",),
    settings=(),
    resource="cpu",
    version=1,
    run=_run_teams,
)

HALVES = Step(
    id="halves",
    label="Find halves and keepers",
    description="Finds half-time, keepers, linesmen and bystanders from where everybody is.",
    needs=("teams", "camera", "field"),
    outputs=("roles.parquet", "halves.json"),
    settings=("field", "halves"),
    resource="cpu",
    version=3,
    run=_run_halves,
)

READ_NUMBERS = Step(
    id="read_numbers",
    label="Read shirt numbers",
    description="Reads the digits on everybody's shirt at up to 60 moments of each track.",
    needs=("prepare", "people"),
    outputs=("digits.parquet",),
    settings=(),
    resource="gpu",
    version=1,
    run=_run_read_numbers,
)

SCORE_NUMBERS = Step(
    id="score_numbers",
    label="Match shirt numbers",
    description="Decides which number each shirt shows, with each team's list of numbers.",
    needs=("read_numbers", "halves"),
    outputs=("reads.parquet",),
    settings=("us", "them"),
    resource="cpu",
    version=2,
    run=_run_score_numbers,
)

TRACKS_STEP = Step(
    id="tracks",
    label="Follow the players",
    description="Joins what is seen of each player into one track, with the number read on it.",
    needs=("camera", "halves", "score_numbers"),
    outputs=("tracks.parquet",),
    settings=("field", "players_on_field"),
    resource="cpu",
    version=4,
    run=_run_tracks,
)

BALL = Step(
    id="ball",
    label="Look for the ball",
    description="Finds everything that might be the ball, fifteen times a second.",
    needs=("prepare",),
    outputs=("candidates.parquet",),
    settings=(),
    resource="gpu",
    version=2,
    run=_run_ball,
)

BALL_PATH_STEP = Step(
    id="ball_path",
    label="Follow the ball",
    description="Chooses the ball's path on the field, and fills the moments when it is hidden.",
    needs=("camera", "tracks", "ball"),
    outputs=("ball_path.parquet",),
    settings=("field",),
    resource="cpu",
    version=2,
    run=_run_ball_path,
)

BEFORE_REPLAY: tuple[Step, ...] = (
    PREPARE, PEOPLE, PANORAMA, FIELD, CAMERA, COLOURS, GROUPS, TEAMS_STEP, HALVES,
    READ_NUMBERS, SCORE_NUMBERS, TRACKS_STEP, BALL, BALL_PATH_STEP,
)  # fmt: skip

REPLAY = Step(
    id="replay",
    label="Prepare Replay",
    description="Writes what Replay shows beside the film, for the whole game.",
    needs=tuple(step.id for step in BEFORE_REPLAY),  # all, for it shows the warnings of all
    outputs=("replay.json", "window-*.json.gz", "people.parquet", "clip-*.json"),
    settings=("us", "them", "field", "players_on_field", "clips"),
    resource="cpu",
    version=1,
    run=_run_replay,
    reads_warnings=True,
)

PIPELINE: tuple[Step, ...] = (*BEFORE_REPLAY, REPLAY)
