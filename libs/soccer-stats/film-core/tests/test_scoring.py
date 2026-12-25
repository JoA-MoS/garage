import json
import math

import pytest
from pandas import DataFrame, concat

from film_core.scoring import compare, role_accuracy, score


def frames(xs, num=0):  # one "us" player on Y=0, 30 fps, ball always at the centre
    return {
        "fps": 30,
        "frames": [{"p": [[x, 0, 0, num, 7, 0, 0, 7]], "b": [0, 0]} for x in xs],
    }


def person(x, code=0, num=0, track=7):
    return [x, 0, code, num, track, 0, 0, track]


def view(*people_per_frame, fps=30):
    return {"fps": fps, "frames": [{"p": list(people), "b": None} for people in people_per_frame]}


def test_jump_pct_counts_steps_over_9_mps():
    assert score(frames([0, 0.1, 0.2, 5.2]))["jump_pct"] == pytest.approx(100 / 3)


def test_jump_pct_uses_the_frame_rate():
    steps = [0, 0.2, 0.4]  # 6 m/s at 30 fps, 12 m/s at 60 fps
    assert score(frames(steps))["jump_pct"] == 0
    assert score(frames(steps) | {"fps": 60})["jump_pct"] == 100


def test_jump_pct_ignores_a_step_across_a_missing_frame():
    assert score(view([person(0)], [], [person(5)], [person(5)]))["jump_pct"] == 0


def test_jump_pct_follows_each_id():
    both = [person(0, track=1), person(20, track=2)]
    assert score(view(both, both[::-1]))["jump_pct"] == 0


def test_follow_is_time_weighted():
    v = frames([0] * 90)
    for f in v["frames"][60:]:
        f["p"][0][4] = 8  # 2 s then 1 s
    assert score(v)["follow_s"] == pytest.approx((4 + 1) / 3)


def test_follow_counts_visible_time_of_players_only():
    seen, gap = [person(0), person(9, code=4, track=9), person(9, code=5, track=10)], []
    v = view(*[seen] * 30, *[gap] * 30, *[seen] * 30)
    assert score(v)["follow_s"] == pytest.approx(2)


def test_ball_measures():
    v = frames([0] * 5)
    for f, ball in zip(v["frames"], [[0, 0], [0.5, 0], [1.5, 0], None, [9, 0]], strict=True):
        f["b"] = ball
    result = score(v)
    assert result["ball_pct"] == 80
    assert result["ball_jump_pct"] == 50  # 15 m/s, 30 m/s; nothing across the gap


def test_number_share():
    assert score(frames([0] * 10, num=25))["num_us_pct"] == 100


def test_number_share_is_per_team_and_includes_keepers():
    v = view([person(0, 0, 5), person(0, 2, 0, 8), person(0, 1, 0, 9), person(0, 4, 3, 10)])
    result = score(v)
    assert (result["num_us_pct"], result["num_them_pct"]) == (50, 0)


def test_measures_with_nothing_to_measure_are_nan():
    result = score(view([person(0)], [person(0)]))
    assert math.isnan(result["num_them_pct"]) and math.isnan(result["ball_jump_pct"])
    assert result["ball_pct"] == 0


def test_compare_direction_matters():
    base = {"jump_pct": 0.10, "follow_s": 100}
    assert compare({"jump_pct": 0.05, "follow_s": 140}, base) == []  # better both ways
    assert compare({"jump_pct": 0.20, "follow_s": 80}, base) == [
        "jump_pct 0.2 vs 0.1",
        "follow_s 80 vs 100",
    ]


def test_compare_tolerance_and_small_percentage_slack():
    assert compare({"follow_s": 90}, {"follow_s": 100}) == []
    assert compare({"follow_s": 89.9}, {"follow_s": 100}) == ["follow_s 89.9 vs 100"]
    assert compare({"jump_pct": 0.15}, {"jump_pct": 0.10}) == []
    assert compare({"jump_pct": 0.16}, {"jump_pct": 0.10}) != []
    assert compare({"follow_s": 0.96}, {"follow_s": 1.0}, tol=0) != []  # slack is for percentages


def test_compare_never_passes_a_missing_measure():
    base = {"follow_s": 100, "n": 150}
    assert compare({}, base) == ["follow_s missing vs 100"]  # a sample size is not a score
    assert compare({"follow_s": math.nan}, base) == ["follow_s missing vs 100"]
    assert compare({"follow_s": 5}, {"follow_s": math.nan}) == []


def test_compare_reads_a_baseline_saved_as_json():
    saved = json.loads('{"role_pct": 90.0, "num_pct": null, "n": 48, "num_n": 0, "num_visible": 2}')
    assert compare(saved, saved) == []
    assert compare({"role_pct": 90.0, "num_pct": math.nan, "n": 48}, saved) == []
    assert compare({"role_pct": 70.0, "num_pct": 100, "n": 48}, saved) == ["role_pct 70 vs 90"]


def test_compare_ignores_every_sample_size():
    base = {"num_pct": 100.0, "n": 147, "num_n": 18, "num_visible": 31}
    assert compare({"num_pct": 100.0, "n": 10, "num_n": 1}, base) == []


def test_compare_fails_when_a_measure_became_null():
    assert compare({"num_pct": None}, {"num_pct": 100.0}) == ["num_pct missing vs 100"]


def boxes(*rows, **more):
    columns = ["frame", "x1", "y1", "x2", "y2", "role", "num"]
    return DataFrame(rows, columns=columns).assign(**more)


ONE = boxes((1, 0, 0, 10, 20, "us", 25))


def test_role_accuracy_matches_by_overlap():
    pos = DataFrame(
        {"frame": [1], "x1": [0], "y1": [0], "x2": [10], "y2": [20], "role": ["us"], "num": [25]}
    )
    assert role_accuracy(pos, pos.assign(x1=1))["role_pct"] == 100


def test_role_accuracy_needs_the_same_frame_and_half_overlap():
    assert role_accuracy(ONE.assign(frame=2), ONE)["role_pct"] == 0
    assert role_accuracy(ONE.assign(x1=5, x2=15), ONE)["role_pct"] == 0


def test_role_accuracy_takes_the_best_overlap():
    near = ONE.assign(x1=2, x2=12, role="them", num=9)
    assert role_accuracy(concat([near, ONE]), ONE) == {"role_pct": 100, "num_pct": 100, "n": 1}


def test_role_accuracy_treats_no_box_and_staff_as_none():
    truth = ONE.assign(role="none", num=0)
    assert role_accuracy(ONE.assign(frame=2), truth)["role_pct"] == 100
    assert role_accuracy(ONE.assign(role="staff"), truth)["role_pct"] == 100
    assert role_accuracy(ONE.assign(role="uncertain"), truth)["role_pct"] == 0


def test_role_accuracy_ignores_ball_boxes_and_unsure_truth():
    truth = boxes((1, 0, 0, 10, 20, "us", 25), (1, 50, 0, 60, 20, "them", 7), unsure=[False, True])
    assert role_accuracy(ONE.assign(role="ball"), truth) == pytest.approx(
        {"role_pct": 0, "num_pct": math.nan, "n": 1}, nan_ok=True
    )


def test_number_accuracy_counts_only_numbers_on_both_sides():
    truth = boxes(
        (1, 0, 0, 10, 20, "us", 25),  # right
        (2, 0, 0, 10, 20, "us", 25),  # wrong
        (3, 0, 0, 10, 20, "us", 0),  # none visible
        (4, 0, 0, 10, 20, "us", 25),  # none shown
    )
    pos = truth.assign(num=[25, 26, 31, None])
    assert role_accuracy(pos, truth) == {"role_pct": 100, "num_pct": 50, "n": 4}


def test_role_accuracy_without_a_number_column():
    result = role_accuracy(ONE.drop(columns="num"), ONE)
    assert result["role_pct"] == 100 and math.isnan(result["num_pct"])
