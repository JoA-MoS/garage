import numpy as np
import pandas as pd
import pytest
from walkers import FIELD, together, walk

from film_core.ball_path import _best_chains, choose_path
from film_core.camera import Camera
from film_core.schema import BALL_CANDIDATES, BALL_PATH

EYE = np.array([0.0, -32.0, 4.0])


def camera(turn=0.0) -> Camera:
    """Looks at the middle of the field, and swings by `turn` degrees to both sides."""
    t = np.arange(0, 121, 0.1)
    angle = np.radians(turn) * np.sin(t / 3)
    dip = np.arctan2(EYE[2], -EYE[1])
    forward = np.c_[np.sin(angle) * np.cos(dip), np.cos(angle) * np.cos(dip), 0 * t - np.sin(dip)]
    right = np.c_[np.cos(angle), -np.sin(angle), 0 * t]
    R = np.stack([right, np.cross(forward, right), forward], axis=1)
    return Camera(t, R, np.full(len(t), 400.0), np.zeros(len(t)), EYE)


def seen(X, Y, start=0.0, end=10.0, conf=0.5, cam=None) -> pd.DataFrame:
    """Candidates, fifteen a second, of something at X, Y: numbers or functions of the time."""
    frame = np.arange(2 * round(start * 15), 2 * round(end * 15), 2)
    t = frame / 30
    X, Y = (np.broadcast_to(v(t) if callable(v) else v, len(t)).astype(float) for v in (X, Y))
    u, v = (cam or camera()).to_image(t, np.c_[X, Y]).T
    table = {"frame": frame, "t": t, "x1": u - 4, "y1": v - 4, "x2": u + 4, "y2": v + 4}
    return pd.DataFrame(table | {"conf": conf})[list(BALL_CANDIDATES)].astype(BALL_CANDIDATES)


def both(*tables) -> pd.DataFrame:
    return pd.concat(tables).sort_values("frame", kind="stable", ignore_index=True)


NOBODY = together(walk(1, "us", 0, 20)).iloc[:0]
rolling = lambda t: -15 + 2 * t


def path_of(cands, players=NOBODY, cam=None, **options) -> pd.DataFrame:
    path = choose_path(cands, players, cam or camera(), FIELD, **options)
    assert dict(path.dtypes.astype(str)) == BALL_PATH
    assert path.frame.is_monotonic_increasing and path.frame.is_unique
    assert np.allclose(path.t, path.frame / 30)
    assert path[["X", "Y"]].notna().all(axis=None)
    return path


@pytest.mark.parametrize("turn", [0, 40])
def test_a_moving_ball_is_chosen_over_a_surer_cone(turn):
    cam = camera(turn)
    # The far cone is out of the picture for part of the time when the camera turns.
    cones = [seen(X, 5, end=60, conf=0.9, cam=cam) for X in (3, 30)]
    X = lambda t: 12 * np.sin(t / 4)
    cands = both(*cones, seen(X, -8, end=60, conf=0.3, cam=cam))
    before = cands.copy()
    path = path_of(cands, cam=cam)
    assert np.abs(path.X - X(path.t)).max() < 0.15 and np.abs(path.Y + 8).max() < 0.1
    assert len(path) == 1799
    pd.testing.assert_frame_equal(cands, before)  # what is left out here is still in the file


def test_every_other_frame_is_filled_and_says_so():
    path = path_of(seen(rolling, 0))
    assert path.frame.tolist() == list(range(299))
    assert (path.src == np.where(path.frame % 2, "interp", "det")).all()


def test_a_short_gap_is_filled_and_a_long_one_with_nobody_near_is_not():
    far = together(walk(1, "us", rolling, 6, end=20))
    cands = both(seen(rolling, 0, 0, 5), seen(rolling, 0, 5.5, 8), seen(rolling, 0, 13, 15))
    path = path_of(cands, far)
    short = path[(path.t > 5) & (path.t < 5.45)]
    assert len(short) == 13 and (short.src == "interp").all()
    assert np.abs(short.X - rolling(short.t)).max() < 0.1
    assert not ((path.t > 8) & (path.t < 13)).any()
    assert set(path.src) == {"det", "interp"}


def test_a_hidden_ball_goes_with_the_player_who_had_it():
    cands = both(seen(rolling, 0, 0, 5), seen(rolling, 0, 10, 15))
    players = together(
        walk(1, "us", rolling, 0.5, end=20),
        walk(2, "official", rolling, 0.1, end=20),
        walk(3, "them", rolling, np.nan, end=20),
    )
    path = path_of(cands, players)
    hidden = path[(path.t > 5) & (path.t < 9.9)]
    assert len(hidden) == 146 and (hidden.src == "carried").all()
    assert np.abs(hidden.X - rolling(hidden.t)).max() < 0.1
    assert path[path.src == "carried"].Y.iloc[5:-5].to_numpy() == pytest.approx(0.5)


def test_a_ball_found_far_from_the_player_who_had_it_leaves_the_gap_open():
    cands = both(seen(lambda t: 2 * t - 4, 0, 0, 2), seen(lambda t: 2 * t - 4, 0, 8, 10))
    path = path_of(cands, together(walk(1, "us", 0, 0.5)))
    assert set(path.src) == {"det", "interp"} and not path.t.between(2.1, 7.9).any()


def test_a_player_not_followed_through_the_gap_carries_nothing():
    lost = walk(1, "us", rolling, 0, end=20)
    lost.loc[(lost.t > 6) & (lost.t < 8), "Y"] = np.nan  # seen, but above the horizon
    cands = both(seen(rolling, 0, 0, 5), seen(rolling, 0, 10, 15))
    assert not (path_of(cands, together(lost)).src == "carried").any()


def test_a_leap_out_and_back_faster_than_a_kick_is_removed():
    def X(t):
        return rolling(t) + np.interp(t, [5, 5.1, 5.2], [0, 4, 0])  # 40 m/s

    path = path_of(seen(X, 0))
    assert np.abs(path.X - rolling(path.t)).max() < 0.5 and len(path) == 299


def test_a_shot_that_seems_faster_than_a_kick_does_not_take_out_what_came_before_it():
    # It is in the air, where its place on the ground runs away. Before it the ball jerked a little.
    def X(t):
        return np.interp(t, [0, 3, 3.1, 3.4, 3.9], [-10, -4, 0, 1, 21])

    path = path_of(seen(X, 0, 0, 3.9))
    assert path.t.between(3.1, 3.4).sum() == 10


def test_a_ball_behind_the_goal_line_is_kept():
    end = FIELD.half_length
    shot = lambda t: np.minimum(end - 15 + 12 * t, end + 1.8)
    path = path_of(seen(shot, 1, end=3))
    assert path.X.max() == pytest.approx(end + 1.8, abs=0.05) and path.t.max() > 2.9


def test_no_candidates_give_an_empty_path():
    assert path_of(seen(0, 0).iloc[:0]).empty
    sky = seen(0, 0)
    sky[["y1", "y2"]] = 100.0, 108.0
    assert path_of(sky).empty
    assert path_of(seen(0, 0, end=0.05, conf=0.1)).empty  # one doubtful candidate


def test_what_looks_like_a_ball_now_and_then_all_game_is_left_out():
    cam = camera()
    wheel = [seen(20, 3, 60 * n + 30, 60 * n + 31, conf=0.9, cam=cam) for n in range(12)]
    # The ball is put down on the same spot in two of those minutes, and crosses the wheel's once.
    kick = lambda t: 5 * np.maximum(t % 60 - 2, 0)
    spot = [seen(kick, 0, 60 * n, 60 * n + 3, conf=0.3, cam=cam) for n in (4, 8)]
    across = lambda t: 20 + 5 * (t - 602)
    path = path_of(both(*wheel, *spot, seen(across, 3, 600, 604, cam=cam)), cam=cam)
    assert sorted(set(path.t // 60)) == [4, 8, 10]
    assert path[path.t > 600].X.between(9, 31).all() and (path.t >= 600).sum() == 119


def test_a_ball_that_flies_over_the_touchline_is_followed_but_one_out_there_is_not():
    side = FIELD.half_width
    out = lambda t: 15 + 6 * t
    gone = both(seen(0, out, 0, 2.5), seen(20, side + 6, 0, 8, conf=0.9))
    path = path_of(gone)
    assert path.Y.max() == pytest.approx(out(2.5 - 1 / 15), abs=0.6) and path.Y.max() > side + 4
    assert np.abs(path.X).max() < 0.1 and path.t.max() < 2.6


@pytest.mark.parametrize(("seconds", "metres", "filled"), [(0.25, 3, True), (0.6, 3, False)])
def test_a_gap_is_filled_only_if_little_can_have_happened_in_it(seconds, metres, filled):
    gone = lambda t: 1.5 * (t - 3) + np.where(t < 3.1, 0, metres - 1.5 * seconds)
    path = path_of(both(seen(gone, 0, 0, 3), seen(gone, 0, 3 + seconds, 6)))
    assert ((path.t > 2.95) & (path.t < 2.9 + seconds)).any() == filled


@pytest.mark.parametrize(("wait", "filled"), [(0.05, True), (0.25, False)])
def test_a_gap_across_the_line_is_filled_only_within_one_piece(wait, filled):
    side = FIELD.half_width + 0.5
    out = lambda t: side + 6 * (t - 3)  # over the line at three seconds
    path = path_of(both(seen(0, out, 0, 3), seen(0.5, out, 3 + wait, 4)))
    assert path.t.max() > 3.8
    assert ((path.t > 2.95) & (path.t < 2.94 + wait)).any() == filled


def test_what_moves_just_outside_the_touchline_is_no_ball():
    passer_by = seen(rolling, FIELD.half_width + 1, 0, 6, conf=0.9)
    assert path_of(passer_by).empty


def test_the_ball_that_left_the_field_counts_in_full_out_there():
    side = FIELD.half_width
    gone = lambda t: side - 6 + 6 * np.minimum(t, 2) + 0.5 * np.maximum(t - 2, 0)
    ball = both(seen(0, gone, 0, 2, conf=0.4), seen(0, gone, 2.4, 6, conf=0.4))
    boot = seen(lambda t: -8 + t, side - 4, 2.4, 6, conf=0.2)
    path = path_of(both(ball, boot))
    assert np.abs(path.X).max() < 0.1 and path.t.max() > 5.9
    # The same out there without a ball that went there.
    path = path_of(both(ball[ball.t > 2.2], boot))
    assert path.X.max() < -1


def test_what_lay_outside_before_the_ball_left_is_not_the_ball():
    end = FIELD.half_length
    shot = lambda t: end - 20 + 10 * (t - 4)
    ball = seen(shot, 0, 4, 6.4)
    spare = lambda t: end + 5 + 0.3 * np.sin(t)
    behind = [seen(spare, 1, a, b, conf=0.8) for a, b in ((0, 1), (6.8, 12))]
    path = path_of(both(ball, *behind))
    assert path.t.min() == 4 and path.t.max() < 6.4
    # Nothing lay there before.
    path = path_of(both(ball, behind[1]))
    assert path.t.max() > 11.9


def test_other_balls_out_there_do_not_count_in_full_after_one_another():
    end = FIELD.half_length
    ball = both(seen(rolling, 0, 0, 4), seen(rolling, 0, 4.4, 9, conf=0.3))
    first = seen(lambda t: end - 22 + 8 * t, 8, 2, 4, conf=0.3)
    others = [
        seen(lambda t, n=n: end + 4 + 4 * n + 2.5 * (t - 4.4 - n), 8, 4.4 + n, 5.2 + n, conf=0.8)
        for n in range(4)
    ]
    path = path_of(both(ball, first, *others))
    assert np.abs(path.Y).max() < 0.1 and path.t.max() > 8.9


def test_no_wrong_thing_is_taken_only_to_get_across_a_long_wait():
    ball = [seen(rolling, 0, 0, 5, conf=0.3), seen(rolling, 0, 11, 20, conf=0.9)]
    bridge = [seen(lambda t: 4 + t / 3, 14, a, b, conf=0.2) for a, b in ((3, 7.5), (8, 10.5))]
    path = path_of(both(*ball, *bridge))
    assert np.abs(path.Y[path.t < 5]).max() < 0.1 and (path.t < 4.9).sum() == 147
    assert np.abs(path.Y[path.t > 11]).max() < 0.1


def test_a_ball_that_comes_to_rest_or_is_kicked_after_one_is_kept():
    roll = lambda t: np.minimum(-15 + 4 * t, 5)  # rests from five seconds
    path = path_of(seen(roll, 0, 0, 20))
    assert path.t.max() > 19.9 and np.abs(path.X - roll(path.t)).max() < 0.5
    kick = lambda t: np.maximum(4 * (t - 15), 0) - 5
    path = path_of(seen(kick, 0, 0, 20))
    assert path.t.min() == 0 and np.abs(path.X - kick(path.t)).max() < 0.5
    # The kick is too fast to be linked with the ball at rest.
    path = path_of(both(seen(0, 0, 0, 15), seen(lambda t: 3 + 20 * (t - 15.2), 0, 15.2, 17)))
    assert path.t.min() == 0 and path.t.max() > 16.8
    # But not for minutes: that is a spare ball which someone put there.
    path = path_of(seen(roll, 0, 0, 100))
    assert 30 < path.t.max() < 40


def test_what_rests_is_judged_by_its_own_time_and_not_by_the_minute():
    ball = seen(lambda t: 6 * np.sin(t), -10, 40, 51.5, conf=0.4)
    cone = seen(12, 0, 52, 68, conf=0.9)
    path = path_of(both(ball, cone))
    assert path.t.max() < 51.5


def test_a_still_thing_is_one_also_when_the_camera_turns_away_from_it():
    cam = camera(40)
    X = 30.0
    t = np.arange(0, 120, 1 / 15)
    u, _ = cam.to_image(t, np.c_[np.full(len(t), X), np.full(len(t), 5.0)]).T
    cone = seen(X, 5, 0, 120, conf=0.9, cam=cam)[(u > 0) & (u < 1920)]
    assert 0.1 < len(cone) / len(t) < 0.7
    cone = both(cone, cone.assign(x1=cone.x1 + 14, x2=cone.x2 + 14))  # two beside each other
    ball = seen(lambda t: 6 * np.sin(t), -8, 0, 120, conf=0.3, cam=cam)
    path = path_of(both(cone, ball[(ball.t % 20) < 12]), cam=cam)
    assert path.X.max() < 7


def test_nothing_outside_is_reached_faster_than_any_kick():
    ball = seen(lambda t: -10 + 2 * t, 0, 0, 5)
    cone = seen(5, FIELD.half_width + 6, 5.3, 12, conf=0.9)  # 100 m/s; the camera just turned there
    assert path_of(both(ball, cone)).t.max() < 5


def test_a_gap_that_no_kick_could_cross_stays_open():
    path = path_of(both(seen(-15, 0, 0, 3), seen(15, 0, 3.5, 6)))  # 60 m/s
    assert not ((path.t > 2.95) & (path.t < 3.4)).any()


def test_what_is_left_of_a_chain_is_kept_when_a_better_one_took_its_first_piece():
    first = seen(rolling, 0, 0, 4, conf=0.6)
    better = seen(lambda t: -7 + 3 * (t - 4), 4, 4.5, 8, conf=0.9)
    # Goes on for longer than the better one, and is alone from there.
    other = seen(lambda t: -7 + 1.5 * (t - 4), -4, 4.5, 7, conf=0.5)
    alone = seen(lambda t: -2 + 1.5 * (t - 7), -4, 8.5, 12, conf=0.5)
    path = path_of(both(first, better, other, alone))
    assert np.abs(path.Y[path.t < 3.8]).max() < 0.1
    assert path.Y[path.t.between(4.7, 7.8)].to_numpy() == pytest.approx(4, abs=0.1)
    assert (path.t >= 8.5).sum() == 103 and np.abs(path.Y[path.t > 8.6] + 4).max() < 0.1


def test_what_lies_in_a_spot_once_and_not_for_long_may_be_the_ball():
    goes = lambda t: 6 * np.sin(t)
    ball = both(seen(goes, 6, 0, 35), seen(goes, 6, 57, 95))
    rests = seen(-2, 0, 36, 56, conf=0.6)  # nothing is seen to come to it or to leave it
    assert path_of(both(ball, rests)).t.between(36, 56).sum() > 590
    # It is there again soon after, or the film ends too soon to know.
    again = seen(-2, 0, 80, 92, conf=0.6)
    assert not path_of(both(ball, rests, again)).t.between(36.5, 55.5).any()
    assert not path_of(both(ball[ball.t < 70], rests)).t.between(36.5, 55.5).any()


def test_what_never_moves_is_no_ball_of_its_own():
    boot = seen(lambda t: 0.5 * np.sin(t), 5, 2, 5, conf=0.9)  # too short for a thing that stays
    assert path_of(boot).empty
    waits = both(seen(-5, 0, 0, 3), seen(lambda t: -5 + 5 * (t - 3), 0, 3, 5))
    assert path_of(waits).t.min() == 0  # but a ball that is kicked later is one all the time


def test_progress_is_told():
    told = []
    path_of(seen(rolling, 0), on_progress=lambda *a: told.append(a))
    assert told[-1] == (150, 150)


def chosen(*pieces) -> str:
    """The names of the pieces that `_best_chains` takes.

    Each is (name, first frame, last frame, X at the start, X at the end, score, and what differs).
    """
    rows, since = [], []
    for n, (_, f0, f1, X0, X1, score, *rest) in enumerate(pieces):
        row = {"rows": [n], "f0": f0, "f1": f1, "X0": X0, "Y0": 0, "X1": X1, "Y1": 0}
        row |= {"score": score, "extra": 0, "out0": False, "out1": False, "out": False}
        more = rest[0] if rest else {}
        since.append(more.get("since", f0))
        rows.append(row | {"moves": True} | {k: v for k, v in more.items() if k != "since"})
    table = pd.DataFrame(rows).astype({"X0": float, "X1": float, "score": float, "extra": float})
    assert table.f0.is_monotonic_increasing
    return "".join(sorted(pieces[n][0] for n in _best_chains(table, np.array(since, float))))


def outside(extra, **more):
    return {"out0": True, "out1": True, "out": True, "extra": extra} | more


def test_a_chain_that_lost_its_first_piece_to_a_better_one_keeps_the_rest():
    a, b = ("a", 0, 100, 0, 5, 5), ("b", 110, 200, 5, 9, 9)
    c, d = ("c", 110, 200, 5, 60, 3), ("d", 210, 300, 60, 64, 3)
    assert chosen(a, b, c, d) == "abd"


def test_a_long_wait_costs_the_same_with_and_without_something_in_it():
    true, wrong = ("a", 0, 100, 0, 5, 3), ("w", 20, 130, 20, 23, 2)
    assert chosen(true, wrong, ("z", 240, 900, 23, 40, 50)) == "az"


def test_what_stands_alone_must_be_worth_more_than_a_long_wait():
    assert chosen(("a", 0, 20, 0, 5, 1.0)) == ""
    assert chosen(("a", 0, 20, 0, 5, 1.5)) == "a"


def test_two_pieces_of_one_chain_may_overlap_a_little():
    assert chosen(("a", 0, 100, 0, 5, 5), ("b", 90, 200, 5, 9, 6)) == "ab"
    assert chosen(("a", 0, 100, 0, 5, 5), ("b", 70, 200, 5, 9, 6)) == "b"


def test_outside_only_what_the_ball_became_is_taken():
    ball = ("a", 0, 100, 25, 35, 5)
    assert chosen(ball, ("o", 105, 200, 38, 40, 0.5, outside(2))) == "ao"
    assert chosen(ball, ("o", 145, 200, 38, 40, 0.5, outside(2))) == "a"  # too long a wait
    assert chosen(ball, ("o", 105, 200, 38, 40, 0.5, outside(2, since=20))) == "a"  # lay there
    assert chosen(ball, ("o", 105, 200, 36, 40, 0.5, outside(2, since=20))) == "ao"  # beside it


def test_the_next_thing_outside_counts_in_full_only_if_the_first_started_where_the_ball_was():
    ball, inside = ("a", 0, 100, 25, 35, 5), ("i", 105, 300, 33, 25, 2)
    after = ("p", 155, 300, 43, 45, 0.4, outside(1.6))
    assert chosen(ball, inside, ("o", 105, 150, 38, 40, 0.2, outside(0.8)), after) == "ai"
    assert chosen(ball, inside, ("o", 105, 150, 36, 40, 0.2, outside(0.8)), after) == "aop"
