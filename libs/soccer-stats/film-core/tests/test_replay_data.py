"""What Replay gets, from made-up tracks."""

import json

import numpy as np
import pandas as pd
import pytest
from scipy.spatial.transform import Rotation

from film_core import scoring
from film_core.camera import Camera
from film_core.field import Field
from film_core.halves import HalvesGuess
from film_core.replay_data import (
    DRAWN,
    clip_data,
    frames_of,
    game_info,
    kit_colours,
    players_shown,
)
from film_core.schema import BALL_PATH, COLOURS
from film_core.settings import GameSettings

SETTINGS = GameSettings.model_validate(
    {
        "game_id": "2030-01-02-home-rivals",
        "sources": ["game.mp4"],
        "players_on_field": 7,
        "us": {"display_name": "Zebras"},
        "them": {"display_name": "Yaks"},
        "field": {"length_m": 70, "width_m": 50, "snap_lines": []},
    }
)
FIELD = Field.of(SETTINGS.field)
LEVEL = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])
DOWN = Rotation.from_euler("x", 12, degrees=True).as_matrix() @ LEVEL
CAM = Camera([0, 1000], [DOWN, DOWN], [600, 600], [1, 1], (0, -32, 4))
HALVES = HalvesGuess(halftime_s=None, us_defends_first="left", agreement=1.0)
NO_BALL = pd.DataFrame(columns=list(BALL_PATH)).astype(BALL_PATH)


def stretch(frames, X=0.0, Y=0.0, role="us", frag=1, track=None, num=None):
    table = pd.DataFrame({"frame": np.asarray(frames)}).assign(X=X, Y=Y, role=role, frag_id=frag)
    table["track_id"] = frag if track is None else track
    table["num"] = pd.array([num] * len(table), dtype="Int64")
    return table.assign(det=np.arange(len(table)) + 10_000 * frag)


def shown(*stretches, per_side=7):
    return players_shown(pd.concat(stretches, ignore_index=True), CAM, FIELD, per_side)


def window(players, ball=NO_BALL, start_s=0, length_s=1, halves=HALVES, **more):
    colours = {role: list(colour) for role, colour in DRAWN.items()}
    return clip_data(
        players, ball, CAM, SETTINGS, start_s, length_s, colours=colours, halves=halves, **more
    )


def ball_at(*rows):
    table = [(frame, frame / 30, x, y, src) for frame, x, y, src in rows]
    return pd.DataFrame(table, columns=list(BALL_PATH)).astype(BALL_PATH)


def test_places_are_smoothed_more_away_from_the_camera_than_sideways():
    frames = np.arange(300)
    noise = np.random.default_rng(3).normal(0, 0.3, (2, 300))
    # Straight ahead of the camera and far away, so Y is the direction away from it.
    got = shown(stretch(frames, X=noise[0], Y=20 + noise[1]))
    assert got.X.std() > 1.5 * (got.Y.std())
    assert got.X.std() < 0.5 * noise[0].std()
    # At the side of the field that direction is another one.
    ahead = np.array([1.0, 1.0]) / np.sqrt(2)
    across = np.array([1.0, -1.0]) / np.sqrt(2)
    place = CAM.C[:2] + 45 * ahead + noise[0][:, None] * across + noise[1][:, None] * ahead
    got = shown(stretch(frames, X=place[:, 0], Y=place[:, 1]))[["X", "Y"]].to_numpy()
    assert (got @ across).std() > 1.5 * (got @ ahead).std()


def test_somebody_who_runs_keeps_place_and_gets_a_speed():
    frames = np.arange(90)
    got = shown(stretch(frames, X=-10 + 5 * frames / 30, Y=0.0)).set_index("frame")
    middle = got.loc[20:70]
    np.testing.assert_allclose(middle.X, -10 + 5 * middle.index / 30, atol=0.05)
    np.testing.assert_allclose(middle.vX, 5, atol=0.1)
    np.testing.assert_allclose(middle.vY, 0, atol=0.1)


@pytest.mark.parametrize(("length", "left"), [(5, 0), (6, 6)])
def test_stretches_under_6_frames_are_dropped(length, left):
    assert len(shown(stretch(range(length)))) == left


def test_a_jump_starts_anew_and_is_not_smoothed_away():
    X = np.r_[np.zeros(30), np.full(30, 12.0), np.zeros(3)]
    got = shown(stretch(range(63), X=X)).set_index("frame")
    assert got.index.tolist() == list(range(60))  # the last 3 frames are noise
    np.testing.assert_allclose(got.X, X[:60], atol=1e-6)
    np.testing.assert_allclose(got.vX, 0, atol=1e-6)


def test_short_holes_are_filled_and_long_ones_are_not():
    frames = np.r_[np.arange(20), np.arange(28, 50), np.arange(60, 80)]
    got = shown(stretch(frames, X=frames / 30, num=25))
    assert got.frame.tolist() == [*range(50), *range(60, 80)]
    assert (got.num == 25).all()


def test_two_stretches_of_one_track_are_never_mixed():
    # The same track_id is a guess; the place must not slide from one stretch to the other.
    got = shown(
        stretch(range(30), X=0.0, frag=1, track=5), stretch(range(31, 60), X=0.7, frag=2, track=5)
    )
    assert set(got.X.round(6)) == {0.0, 0.7}
    assert 30 not in set(got.frame) and set(got.track_id) == {5}


def test_no_more_players_than_can_play_and_the_longest_followed_stay():
    many = [stretch(range(10 * k, 100), X=float(k), frag=k) for k in range(9)]
    officials = [stretch(range(100), X=-9.0 - k, role="official", frag=20 + k) for k in range(9)]
    keeper = stretch(range(85, 100), X=-30.0, role="us_gk", frag=30)  # the shortest
    them = [stretch(range(100), Y=float(k), role="them", frag=40 + k) for k in range(3)]
    got = shown(*many, *officials, keeper, *them, per_side=7)
    last = got[got.frame == 99]
    assert sorted(last[last.role.str.startswith("us")].frag_id) == [0, 1, 2, 3, 4, 5, 30]
    assert last.role.value_counts().to_dict() == {"official": 9, "us": 6, "them": 3, "us_gk": 1}
    counted = [
        sum(p[2] in (0, 2) for p in frame["p"]) for frame in window(got, length_s=3)["frames"]
    ]
    assert max(counted) == 7


def test_who_is_not_sure_is_shown_as_unknown_on_the_field_only():
    got = shown(
        stretch(range(10), role="uncertain", frag=1),
        stretch(range(10), Y=27.0, role="uncertain", frag=2),
        stretch(range(10), Y=27.0, frag=3),
        stretch(range(10), Y=40.0, frag=4),
        stretch(range(10), Y=40.0, role="official", frag=5),
        stretch(range(10), Y=np.nan, frag=6),
    )
    assert dict(zip(got.frag_id, got.role, strict=True)) == {1: "unknown", 3: "us", 5: "official"}


def test_the_window_has_what_the_page_reads():
    players = shown(
        stretch(range(300), X=2.0, Y=3.0, num=25, frag=7, track=3),
        stretch(range(300), role="them_gk", X=30.0, frag=8),
    )
    warning = {"step": "Follow the camera", "text": "Look at minute 3."}
    view = window(players, start_s=5, length_s=2, warnings=[warning])
    view = json.loads(json.dumps(view, allow_nan=False))
    assert (view["t0"], view["fps"], view["n"], len(view["frames"])) == (5, 30, 60, 60)
    assert view["teams"] == {"us": "Zebras", "them": "Yaks"}
    assert (view["field"]["HX"], view["field"]["HY"]) == (35, 25)
    assert set(view["field"]) == {
        "HX", "HY", "PEN_W", "PEN_D", "GA_W", "GA_D", "CIRCLE_R", "GOAL_W",
    }  # fmt: skip
    assert set(view["colors_rgb"]) == {"us", "them", "us_gk", "them_gk", "official", "unknown"}
    assert view["warnings"] == [warning]
    assert view["frames"][0]["p"] == [
        [2, 3, 0, 25, 3, 0, 0, 7],
        [30, 0, 3, 0, 8, 0, 0, 8],
    ]
    assert scoring.score(view)["num_us_pct"] == 100


def test_the_ball_is_not_filled_in_and_says_how_it_was_found():
    ball = ball_at((0, 1.234, 2, "det"), (1, 1.3, 2, "interp"), (4, 9, 9, "carried"))
    frames = window(shown(stretch(range(30))), ball)["frames"]
    assert [f["b"] for f in frames[:6]] == [[1.23, 2], [1.3, 2], None, None, [9, 9], None]
    assert [f["b_src"] for f in frames[:5]] == ["det", "interp", None, None, "carried"]


def test_a_window_without_anybody_is_no_crash():
    nobody = shown(stretch(range(9)).iloc[:0])
    view = window(nobody)
    assert all(f["p"] == [] and f["g"] == [] and f["b"] is None for f in view["frames"])


def test_field_places_land_on_their_pixels():
    H = np.reshape(window(shown(stretch(range(9))))["frames"][3]["H"], (3, 3))
    at = H @ [5, 10, 1]
    np.testing.assert_allclose(at[:2] / at[2], CAM.to_image(0.1, np.array([5.0, 10])), atol=1e-3)


def attacked(view, team, t):
    """How the page looks it up."""
    return min(view["attack"][team], key=lambda entry: abs(entry[0] + 60 - t))[1]


def test_each_team_attacks_the_other_goal_after_half_time():
    players = shown(stretch(range(9)))
    view = window(players, halves=HalvesGuess(1800.0, "left", 1.0))
    assert [attacked(view, "us", t) for t in (0, 1799, 1801, 4000)] == [1, 1, -1, -1]
    assert [attacked(view, "them", t) for t in (0, 1799, 1801, 4000)] == [-1, -1, 1, 1]
    assert attacked(window(players), "us", 4000) == 1
    unknown = window(players, halves=HalvesGuess(None, None, 0.0))
    assert unknown["attack"] == {"us": [], "them": []}


def test_who_leaves_the_picture_is_shown_as_last_seen():
    # Seen for the last time a second before the window starts.
    frames = np.arange(300)
    view = window(shown(stretch(frames, X=-30.0, Y=-22.0, frag=4)), start_s=11, length_s=1)
    X, Y, code, age, track = view["frames"][0]["g"][0]
    assert (X, Y, code, track) == (-30, -22, 0, 4)
    assert age == pytest.approx(1.0, abs=0.1)


def test_a_game_in_chunks_is_the_same_as_in_one_go():
    # Somebody leaves the picture at 29 s, and is still last seen there after the first chunk.
    gone = stretch(range(870), X=-30.0, Y=-22.0, frag=4)
    players = shown(gone, stretch(range(1950), X=5.0, Y=10.0, frag=5, num=25))
    ball = ball_at((899, 1, 2, "det"), (900, 1.1, 2, "interp"))
    whole = list(frames_of(players, ball, CAM, SETTINGS, 0, 1950))
    assert len(whole) == 1950
    assert whole[895]["g"] and whole[905]["g"]
    assert [f["b"] for f in whole[898:902]] == [None, [1, 2], [1.1, 2], None]
    assert whole[600:660] == window(players, ball, start_s=20, length_s=2)["frames"]
    assert whole[890:950] == window(players, ball, start_s=890 / 30, length_s=2)["frames"]
    assert list(frames_of(players, ball, CAM, SETTINGS, 0, 0)) == []


def test_there_is_no_way_to_the_picture_where_the_camera_is_lost():
    cam = Camera(range(5), [DOWN] * 5, [600] * 5, [1, 1, 3, 3, 1], (0, -32, 4))
    made = list(frames_of(shown(stretch(range(9))), NO_BALL, cam, SETTINGS, 0, 150))
    assert [f["H"] is None for f in made[::30]] == [False, False, True, True, False]


def test_what_holds_for_the_whole_game():
    warning = {"step": "Follow the camera", "text": "Look at minute 3."}
    info = game_info(
        SETTINGS, colours={"us": [1, 2, 3]}, halves=HALVES, count=1801, made="abc",
        warnings=[warning],
    )  # fmt: skip
    assert (info["n"], info["windows"], info["window_s"], info["made"]) == (1801, 3, 30, "abc")
    assert (info["fps"], info["warnings"]) == (30, [warning])
    assert info["teams"] == {"us": "Zebras", "them": "Yaks"}
    assert info["field"]["HX"] == 35 and info["attack"]["us"] == [[0, 1]]
    json.dumps(info, allow_nan=False)


def lab_samples(role_colours):
    """20 samples of each role, in OpenCV's 8-bit Lab."""
    rows, tracks = [], []
    for k, (role, lab) in enumerate(role_colours.items()):
        dets = np.arange(20) + 100 * k
        rows.append(pd.DataFrame({"det": dets, "L": lab[0], "a": lab[1], "b": lab[2]}))
        tracks.append(pd.DataFrame({"det": dets, "role": role}))
    return pd.concat(tracks), pd.concat(rows).reindex(columns=list(COLOURS))


def test_teams_are_drawn_in_the_colour_of_their_shirts():
    # Pure red and pure blue as OpenCV gives them; the official's red would look like a player.
    red, blue = (136, 208, 195), (82, 207, 20)
    got = kit_colours(*lab_samples({"us": red, "them": blue, "official": red}))
    np.testing.assert_allclose(got["us"], [255, 0, 0], atol=6)
    np.testing.assert_allclose(got["them"], [0, 0, 255], atol=6)
    assert got["official"] == list(DRAWN["official"])
    assert got["us_gk"] == list(DRAWN["us_gk"])


def test_a_shirt_in_the_shade_is_drawn_brighter_but_a_dark_one_stays_dark():
    dark, orange_in_shade = (51, 126, 137), (92, 145, 151)
    got = kit_colours(*lab_samples({"us": dark, "them": orange_in_shade}))
    assert max(got["us"]) < 60
    assert max(got["them"]) == got["them"][0] == 220


def test_two_teams_in_nearly_the_same_colour_are_drawn_apart():
    dark = (51, 126, 137)
    got = kit_colours(*lab_samples({"us": dark, "them": dark}))
    assert np.linalg.norm(np.subtract(got["us"], got["them"])) > 90


def test_a_colour_seen_too_seldom_is_not_used():
    tracks, samples = lab_samples({"us": (136, 208, 195)})
    assert kit_colours(tracks[:5], samples)["us"] == list(DRAWN["us"])
