"""The step that makes one track for each player, with a made-up game."""

import json

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step

from film_core.camera import Camera
from film_core.schema import READS, ROLES, TRACKS
from video_worker import pipeline
from video_worker.pipeline import PIPELINE, TRACKS_STEP
from video_worker.steps import State

FIELD = {"length_m": 70, "width_m": 50, "snap_lines": []}
SECONDS = 60
CAMERA = (0.5, -32.0, 4.0)


def people(per_side, sides=("us", "them")):
    """Players running in lanes, whom the picture tracker lost for a second every 20 s."""
    t = np.arange(0, SECONDS, 0.1)
    t = t[(t % 20) < 19]
    rows = []
    for s, side in enumerate(sides):
        for k in range(per_side):
            X, Y = 15 * np.sin(t / 8 + k) + 3 * s, -20 + 40 * k / per_side
            track = 100 * s + 10 * k + (t // 20).astype(int)
            rows.append(pd.DataFrame({"t": t, "track_id": track, "role": side, "X": X, "Y": Y}))
    table = pd.concat(rows).sort_values("t", kind="stable", ignore_index=True)
    middle, feet = 960 + 25 * table.X, 540 - 15 * table.Y
    return table.assign(
        det=np.arange(len(table)), frame=(table.t * 30).round().astype(int),
        x1=middle - 5, y1=feet - 40, x2=middle + 5, y2=feet, conf=0.9, interpolated=False,
        track0=table.track_id, means=table.role, distance=1.0, lost=False,
    )[list(ROLES)].astype(ROLES)  # fmt: skip


def reads(roles, numbers):
    """`numbers`: what is read on five boxes of each of these tracks."""
    own = [roles[roles.track_id == track].iloc[:5].assign(num=n) for track, n in numbers.items()]
    if not own:
        return pd.DataFrame(columns=list(READS)).astype(READS)
    found = pd.concat(own)
    return found.assign(side=found.role, text=found.num.astype(str), conf=1.0)[list(READS)].astype(
        READS
    )


def run(storage, roles, found, halftime_s=None, **changes):
    def save(table, name):
        return lambda ctx: table.to_parquet(ctx.output(name))

    def halves(ctx):
        roles.to_parquet(ctx.output("roles.parquet"))
        ctx.output("halves.json").write_text(json.dumps({"halftime_s": halftime_s}))

    camera = Camera([0, 100], [np.eye(3)] * 2, [480, 480], [1, 1], CAMERA)
    steps = [
        step(
            "camera",
            outputs=("camera.npz",),
            run=lambda ctx: camera.save(ctx.output("camera.npz")),
        ),
        step("halves", outputs=("roles.parquet", "halves.json"), run=halves),
        step("score_numbers", outputs=("reads.parquet",), run=save(found, "reads.parquet")),
        TRACKS_STEP,
    ]
    return go(steps, storage, settings(field=FIELD, **changes))


def test_it_is_in_the_pipeline_and_uses_only_the_processor():
    assert TRACKS_STEP in PIPELINE and TRACKS_STEP.resource == "cpu"


def test_everybody_gets_one_track_and_the_numbers_read_on_it(storage):
    roles = people(9)
    result, seen = run(storage, roles, reads(roles, {0: 25, 1: 25, 2: 25, 110: 31}))
    assert result.states["tracks"] == State.DONE, result.errors
    tracks = pd.read_parquet(storage.path("tracks/tracks.parquet"))
    assert dict(tracks.dtypes.astype(str)) == TRACKS
    assert tracks.groupby("role").track_id.nunique().to_dict() == {"us": 9, "them": 9}
    assert len(tracks) == len(roles)
    assert tracks.groupby("num").track_id.nunique().to_dict() == {25: 1, 31: 1}
    assert tracks[tracks.num == 25].track0.unique().tolist() == [0, 1, 2]
    record = result.records["tracks"]
    assert record.warnings == []
    assert record.measurements["us_people"] == 9
    assert any(e.step == "tracks" and e.progress for e in seen.events)


def test_the_camera_stands_where_the_camera_track_says(storage, monkeypatch):
    used = []

    def build_tracks(placed, reads, field, camera_m, *rest, **more):
        used.append(tuple(camera_m))
        return build(placed, reads, field, camera_m, *rest, **more)

    build = pipeline.build_tracks
    monkeypatch.setattr(pipeline, "build_tracks", build_tracks)
    roles = people(1)
    result, _ = run(storage, roles, reads(roles, {}))
    assert result.states["tracks"] == State.DONE, result.errors
    assert used == [CAMERA]


def test_half_time_parts_people_without_a_number(storage):
    roles = people(1)
    result, _ = run(storage, roles, reads(roles, {}), halftime_s=30.0)
    assert result.states["tracks"] == State.DONE, result.errors
    tracks = pd.read_parquet(storage.path("tracks/tracks.parquet"))
    assert tracks.groupby("role").track_id.nunique().to_dict() == {"us": 2, "them": 2}


@pytest.mark.parametrize(("allowed", "warned"), [(11, False), (9, True)])
def test_more_people_than_can_play_are_reported_without_the_setting(storage, allowed, warned):
    roles = people(11)
    result, _ = run(storage, roles, reads(roles, {}), players_on_field=allowed)
    warnings = result.records["tracks"].warnings
    assert [("our team" in text, "opponents" in text) for text in warnings] == (
        [(True, False), (False, True)] if warned else []
    )
    assert not any(str(allowed) in text for text in warnings)


def test_a_team_nobody_was_found_of_is_reported(storage):
    roles = people(3, sides=("us",))
    result, _ = run(storage, roles, reads(roles, {}))
    assert result.states["tracks"] == State.DONE, result.errors
    [warning] = result.records["tracks"].warnings
    assert "opponents" in warning


def test_nobody_at_all_is_no_crash(storage):
    roles = people(1).iloc[:0]
    result, _ = run(storage, roles, reads(roles, {}))
    assert result.states["tracks"] == State.DONE, result.errors
    assert len(result.records["tracks"].warnings) == 2
