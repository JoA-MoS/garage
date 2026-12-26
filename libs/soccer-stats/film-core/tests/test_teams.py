import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from film_core.camera import Camera, place, place_error
from film_core.field import Field
from film_core.halves import HalvesGuess, find_halves
from film_core.scoring import role_accuracy
from film_core.settings import FieldSettings, GameSettings
from film_core.teams import assign_sides, keeper_presence, refine_roles
from film_core.track_split import split_tracks

FIELD = Field.of(FieldSettings(length_m=70, width_m=50, snap_lines=[]))
HALVES = HalvesGuess(1000.0, "left", 1.0)


# --- assign_sides


def sampled(*tracks, distance=1.0):
    people, sides, det = [], [], 0
    for track, means in enumerate(tracks):
        n = max(10 * len(means), 5)
        people.append(pd.DataFrame({"det": det + np.arange(n), "track_id": track}))
        at = det + np.arange(len(means)) * 10
        sides.append(pd.DataFrame({"det": at, "means": means, "distance": distance}))
        det += n
    return pd.concat(people, ignore_index=True), pd.concat(sides, ignore_index=True)


def roles(people, sides):
    return assign_sides(people, sides).groupby("track_id").role.agg(lambda r: "/".join(r.unique()))


def test_a_track_takes_the_side_most_of_its_samples_have():
    people, sides = sampled(["us"] * 10, ["them"] * 7 + ["us"] * 3, ["them"] * 6 + ["us"] * 4)
    assert roles(people, sides).tolist() == ["us", "them", "uncertain"]


def test_an_unnamed_group_gives_uncertain():
    people, sides = sampled([None] * 10, ["us"] * 5 + [None] * 5, [])
    assert roles(people, sides).tolist() == ["uncertain"] * 3


def test_ignored_people_are_none_and_remembered_as_ignored():
    result = assign_sides(*sampled(["ignore"] * 5, distance=2.5))
    assert set(result.role) == {"none"} and set(result.means) == {"ignore"}
    assert set(result.distance) == {2.5}


def test_a_track_partly_like_people_to_ignore_is_of_no_team():
    people, sides = sampled(["ignore"] * 4 + ["us"] * 6, ["ignore"] * 3 + ["us"] * 7)
    assert roles(people, sides).tolist() == ["none", "us"]


def test_the_new_tracks_count_not_those_of_the_samples():
    people, sides = sampled(["us"] * 5 + ["them"] * 5)
    people["track_id"] = (np.arange(len(people)) >= 50).astype(int)
    sides["track_id"] = 0
    assert roles(people, sides).tolist() == ["us", "them"]


# --- refine_roles


class Scene:
    """People on the field, two boxes a second. Eight others keep running about."""

    def __init__(self, seconds=60, start=0.0, others=True):
        self.t = start + np.arange(0, seconds, 0.5)
        self.parts, self.count = [], 0
        for k in range(8 if others else 0):
            X = -12 + 3.5 * k + 5 * np.sin(self.t / 3 + k)
            Y = -10 + 3 * k + 3 * np.cos(self.t / 4 + k)
            self.add("us" if k % 2 else "them", X, Y)

    def add(self, role, X, Y, means=None, distance=1.0, err=0.05, t=None):
        t = self.t if t is None else t
        part = pd.DataFrame({"t": t, "track_id": self.count, "role": role, "X": X, "Y": Y})
        named = role if role not in ("uncertain", "none") else None
        part = part.assign(means=means or named, distance=distance, err_x=err, err_y=err)
        self.parts.append(part)
        self.count += 1
        return self.count - 1

    def roles(self, track, halves=HALVES):
        placed = pd.concat(self.parts, ignore_index=True)
        result = refine_roles(placed, FIELD, halves)
        assert result.drop(columns="role").equals(placed.drop(columns="role"))
        return result[result.track_id == track].role.to_numpy()

    def role(self, track, halves=HALVES):
        found = set(self.roles(track, halves))
        assert len(found) == 1, found
        return found.pop()


def test_people_running_about_keep_their_team():
    scene = Scene()
    assert [scene.role(k) for k in range(4)] == ["them", "us", "them", "us"]


def test_a_keeper_shirt_counts_only_at_its_own_end():
    scene = Scene()
    X = 31 + np.sin(scene.t)
    ours, wrong = scene.add("us_gk", -X, 1.0), scene.add("us_gk", X, 1.0)
    assert scene.role(ours) == "us_gk"
    assert scene.role(wrong) not in ("us_gk", "them_gk")


def test_the_ends_change_at_halftime():
    scene = Scene(start=1200.0)
    X = 31 + np.sin(scene.t)
    assert scene.role(scene.add("us_gk", X, 1.0)) == "us_gk"


def test_one_half_only_has_no_change_of_ends():
    scene = Scene(start=1200.0)
    keeper = scene.add("us_gk", -31 + np.sin(scene.t), 1.0)
    assert scene.role(keeper, HalvesGuess(None, "left", 1.0)) == "us_gk"


@pytest.mark.parametrize(
    ("role", "means", "distance"), [("them", "them", 4.0), ("none", "ignore", 1.0)]
)
def test_somebody_unlike_the_teams_in_goal_is_the_keeper_of_that_end(role, means, distance):
    scene = Scene()
    X = 31 + np.sin(scene.t)
    left = scene.add(role, -X, np.cos(scene.t), means=means, distance=distance)
    right = scene.add(role, X, np.cos(scene.t), means=means, distance=distance)
    assert (scene.role(left), scene.role(right)) == ("us_gk", "them_gk")


def test_a_defender_in_goal_in_the_team_shirt_stays_a_defender():
    scene = Scene()
    assert scene.role(scene.add("us", -31 + np.sin(scene.t), 1.0)) == "us"


def test_only_one_keeper_at_an_end():
    scene = Scene()
    X = -32 + np.sin(scene.t)
    keeper = scene.add("them", X, 1.0, distance=4.0)
    other = scene.add("them", X + 3, 5.0, distance=4.0)
    assert (scene.role(keeper), scene.role(other)) == ("us_gk", "uncertain")


def test_somebody_to_ignore_beside_the_field_does_not_hide_the_keeper():
    scene = Scene()
    keeper = scene.add("none", -31 + np.sin(scene.t), 1.0, means="ignore")
    scene.add("none", -34.5, 24.9 + 0.2 * np.sin(scene.t), means="ignore", err=1.0)
    assert scene.role(keeper) == "us_gk"


def test_a_defender_behind_him_for_a_while_does_not_hide_the_keeper():
    scene = Scene()
    keeper = scene.add("them", -31.0 + np.sin(scene.t), 1.0, distance=4.0)
    scene.add("us", np.where(scene.t < 30, -33.0, -10), 4 + np.sin(scene.t))
    assert scene.role(keeper) == "us_gk"


@pytest.mark.parametrize(("Y", "err"), [(2.0, 0.6), (3.2, 0.6), (0.0, 0.0)])
def test_a_keeper_just_behind_the_goal_line_is_in_goal(Y, err):
    scene = Scene()
    X = -35.5 + 0.2 * np.sin(scene.t)
    keeper = scene.add("none", X, Y, means="ignore", err=err)
    assert scene.role(keeper) == "us_gk"


@pytest.mark.parametrize(("X", "Y"), [(-35.5, 8.0), (-38.5, 0.0)])
def test_somebody_beside_or_behind_the_goal_is_off_the_field(X, Y):
    scene = Scene()
    watcher = scene.add("none", X + 0.2 * np.sin(scene.t), Y, means="ignore", err=0.6)
    assert scene.role(watcher) == "none"


def test_short_tracks_of_a_keeper_count_together():
    scene = Scene()
    keeper = []
    for start in range(0, 60, 6):
        t = scene.t[(scene.t >= start) & (scene.t < start + 5)]
        keeper.append(scene.add("them", -31 + np.sin(t), 1.0, distance=4.0, t=t))
    # Behind the keeper all through two of the tracks.
    t = scene.t[(scene.t >= 12) & (scene.t < 24)]
    scene.add("us", -33.5, 4 + np.sin(t), t=t)
    assert {scene.role(k) for k in keeper} == {"us_gk"}


def test_a_stranger_in_front_of_our_goal_is_no_opponent():
    scene = Scene()
    maybe = scene.add("them", -30 + np.sin(scene.t), 1.0, distance=4.0)
    scene.add("us", -33.5, 4 + np.sin(scene.t))
    assert scene.role(maybe) == "uncertain"


def test_who_stays_behind_everybody_does_not_attack_that_goal():
    scene = Scene()
    keeper = scene.add("us", 33 + np.sin(scene.t), np.cos(scene.t))
    for k in range(2):
        scene.add("them", 27 + np.sin(scene.t + k), 5.0 * k)
    assert scene.role(keeper) == "them_gk"


def test_an_attacker_in_front_of_the_goal_stays_one():
    scene = Scene()
    attacker = scene.add("us", 28 + np.sin(scene.t), np.cos(scene.t))
    scene.add("them", 31 + np.sin(scene.t), 3.0)
    assert scene.role(attacker) == "us"


def test_a_keeper_dressed_like_the_referee_is_found_at_both_ends():
    scene = Scene()
    X = 31 + np.sin(scene.t)
    left = scene.add("official", -X, np.cos(scene.t))
    right = scene.add("official", X, np.cos(scene.t))
    for k in range(2):
        scene.add("them", 26 + np.sin(scene.t + k), 5.0 * k)
    assert (scene.role(left), scene.role(right)) == ("us_gk", "them_gk")


@pytest.mark.parametrize("deep_s", [6, 40])
def test_a_referee_who_comes_deep_for_a_while_stays_official(deep_s):
    scene = Scene()
    X = np.where(scene.t < deep_s, -31.0, 0) + np.sin(scene.t)
    assert scene.role(scene.add("official", X, 3 + np.cos(scene.t))) == "official"


def test_a_referee_in_front_of_the_last_defender_stays_official():
    scene = Scene()
    referee = scene.add("official", -28 + np.sin(scene.t), 6 + np.cos(scene.t))
    scene.add("us", -32 + np.sin(scene.t), 1.0)
    assert scene.role(referee) == "official"


@pytest.mark.parametrize("keeper_s", [6, 60])
@pytest.mark.parametrize(("role", "distance"), [("us_gk", 1.0), ("them", 4.0)])
def test_a_referee_behind_the_keeper_does_not_take_the_goal(role, distance, keeper_s):
    scene = Scene()
    t = scene.t[scene.t < keeper_s]
    keeper = scene.add(role, -31 + np.sin(t), 1.0, distance=distance, t=t)
    # Seen for longer than the short track of the keeper.
    t = scene.t[scene.t < 10]
    referee = scene.add("official", -33.5 + 0.2 * np.sin(t), 4 + np.sin(t), t=t)
    assert (scene.role(keeper), scene.role(referee)) == ("us_gk", "official")


def test_a_referee_in_front_of_somebody_uncertain_stays_official():
    scene = Scene()
    maybe = scene.add("uncertain", -34.5 + 0.2 * np.sin(scene.t), np.cos(scene.t))
    t = scene.t[scene.t < 8]
    referee = scene.add("official", -24.5 + 0.5 * np.sin(t), 3 + np.cos(t), t=t)
    assert (scene.role(maybe), scene.role(referee)) == ("uncertain", "official")


def test_a_linesman_near_the_corner_stays_official():
    scene = Scene()
    linesman = scene.add("official", 33 + np.sin(scene.t), 24.6 + 0.1 * np.cos(scene.t))
    assert scene.role(linesman) == "official"


def test_a_referee_away_from_the_goals_changes_nothing():
    def everybody(referee):
        scene = Scene()
        tracks = [
            scene.add("them", -31 + np.sin(scene.t), 1.0, distance=4.0),
            scene.add("us", 33 + np.sin(scene.t), np.cos(scene.t)),
            scene.add("them", 27 + np.sin(scene.t), 5.0),
        ]
        if referee:
            assert scene.role(scene.add("official", 5 * np.sin(scene.t), 2.0)) == "official"
        return [scene.role(k) for k in [*range(8), *tracks]]

    assert everybody(referee=True) == everybody(referee=False)
    assert everybody(referee=True)[8:] == ["us_gk", "them_gk", "them"]


def test_an_official_is_no_keeper_without_a_known_end_or_in_the_break():
    scene = Scene(600)
    t = 600 + np.arange(0, 300, 0.5)
    late = scene.add("official", -32 + np.sin(t), np.cos(t), t=t)
    deep = scene.add("official", 32 + np.sin(scene.t), np.cos(scene.t))
    assert (scene.role(late), scene.role(deep)) == ("official", "them_gk")
    assert scene.role(deep, HalvesGuess(None, None, 0.0)) == "official"


def test_nobody_is_made_a_keeper_in_the_break():
    scene = Scene(600)
    t = 600 + np.arange(0, 300, 0.5)
    child = scene.add("none", -32 + np.sin(t), np.cos(t), means="ignore", t=t)
    assert scene.role(child) == "uncertain"


def test_position_never_makes_a_team_of_uncertain():
    scene = Scene()
    spots = [(-32.0, 0.0), (5.0, 3.0), (33.0, 2.0)]
    tracks = [
        scene.add("uncertain", x + 3 * np.sin(scene.t), y + np.cos(scene.t), distance=5.0)
        for x, y in spots
    ]
    assert [scene.role(k) for k in tracks] == ["uncertain"] * 3


def offside(scene):
    """X of the second last player at the right end."""
    placed = pd.concat(scene.parts)
    return placed.groupby("t").X.apply(lambda x: x.sort_values().iloc[-2]).to_numpy()


@pytest.mark.parametrize("side", [-1, 1])
@pytest.mark.parametrize("seconds", [6, 40])
def test_somebody_moving_along_the_touchline_is_an_official(side, seconds):
    scene = Scene(seconds)
    y = side * 25.3 + 0.1 * np.sin(scene.t)
    linesman = scene.add("us", offside(scene).clip(0) + 0.5, y)
    assert scene.role(linesman) == "official"


def test_a_coach_walking_along_the_touchline_is_not():
    scene = Scene()
    assert scene.role(scene.add("us", -15 + 3 * np.cos(scene.t / 9), 25.8)) == "none"


def walkers_on_the_line(following):
    """Walks of 20 s along the touchline in our shirt: how many, and which follow the play."""
    scene = Scene(400)
    level, walks = offside(scene).clip(0), []
    for k in range(20):
        now = (scene.t >= 20 * k) & (scene.t < 20 * k + 18)
        t = scene.t[now]
        # The others stay near the second last player too, but walk to and fro.
        X = level[now] if k in following else level[now].mean() + 1.5 * np.sin(1.5 * t)
        walks.append(scene.add("us", X, 25.4 + 0.1 * np.sin(t), t=t))
    return scene, walks


def test_chance_followers_do_not_make_coaches_linesmen():
    scene, walks = walkers_on_the_line({2, 7, 11, 15, 18})
    placed = pd.concat(scene.parts, ignore_index=True)
    found = refine_roles(placed, FIELD, HALVES).groupby("track_id").role.first()
    assert (found[walks] == "official").sum() == 5


def test_where_most_runs_follow_the_play_a_linesman_works():
    scene, walks = walkers_on_the_line(set(range(20)) - {4, 9, 13})
    assert {scene.role(walk) for walk in walks} == {"official"}


def test_somebody_standing_still_while_others_play_is_none():
    scene = Scene(20)
    assert scene.role(scene.add("us", 10.0, 23.5)) == "none"


def test_a_player_who_stands_still_well_inside_stays_a_player():
    scene = Scene(20)
    assert scene.role(scene.add("us", 0.5, 0.0)) == "us"


def test_standing_still_is_no_sign_in_goal_or_when_nobody_plays():
    scene = Scene(20)
    assert scene.role(scene.add("us", -34.0, 3.0)) == "us"
    waiting = Scene(20, others=False)
    tracks = [waiting.add("us", 3.0 * k, 23.5) for k in range(8)]
    assert {waiting.role(k) for k in tracks} == {"us"}


def test_somebody_who_stays_outside_is_none():
    scene = Scene()
    assert scene.role(scene.add("them", 5 + np.sin(scene.t), 26.0)) == "none"


def test_a_player_who_steps_out_for_a_throw_in_stays_a_player():
    scene = Scene()
    Y = np.interp(scene.t, [0, 20, 24, 38, 42, 60], [0, 5, 25.8, 25.8, 15, 0])
    assert scene.role(scene.add("us", 4 + np.sin(scene.t), Y)) == "us"


def test_a_player_who_goes_off_is_none_from_then_on():
    scene = Scene()
    Y = np.interp(scene.t, [0, 20, 24, 60], [0, 5, 27, 27])
    found = scene.roles(scene.add("us", 4 + np.sin(scene.t), Y))
    assert set(found[scene.t < 22]) == {"us"} and set(found[scene.t > 26]) == {"none"}


def test_a_substitute_who_comes_on_becomes_a_player():
    scene = Scene()
    Y = np.interp(scene.t, [0, 36, 40, 60], [27, 27, 15, 0])
    found = scene.roles(scene.add("us", 4 + np.sin(scene.t), Y))
    assert set(found[scene.t < 34]) == {"none"} and set(found[scene.t > 40]) == {"us"}


def test_an_uncertain_position_is_not_taken_for_coming_on():
    scene = Scene()
    Y = 25.5 + 1.3 * np.sin(scene.t / 2)  # up to 0.8 m inside, but a pixel is a metre here
    assert scene.role(scene.add("us", 4 + np.sin(scene.t), Y, err=1.0)) == "none"


def test_ignored_people_well_inside_are_uncertain_not_gone():
    scene = Scene()
    X, Y = 5 + 4 * np.sin(scene.t / 3), 3 * np.cos(scene.t / 3)
    assert scene.role(scene.add("none", X, Y, means="ignore")) == "uncertain"


def test_positions_may_be_missing():
    scene = Scene()
    lost = scene.add("us", np.nan, np.nan)
    X = np.where(scene.t % 3 < 1, np.nan, 5 * np.sin(scene.t))
    partly = scene.add("us", X, X)
    assert (scene.role(lost), scene.role(partly)) == ("none", "us")


def test_an_empty_table():
    scene = Scene(1)
    placed = pd.concat(scene.parts).iloc[:0]
    assert refine_roles(placed, FIELD, HALVES).empty


def test_keeper_presence_is_told_for_each_half_and_end():
    t = np.arange(0, 2000, 1.0)
    placed = pd.DataFrame({"t": t, "track_id": 0, "role": "us", "X": 32.0, "Y": 0.0})
    placed.loc[placed.t < 750, "role"] = "them_gk"
    placed.loc[placed.t >= 1950, "X"] = -32.0  # too short to tell
    assert keeper_presence(placed, FIELD, HALVES) == {(1, "right"): 0.75, (2, "right"): 0.0}


def test_a_keeper_missed_in_the_goal_is_told():
    t = np.arange(0, 900, 1.0)
    placed = pd.DataFrame({"t": t, "track_id": 0, "role": "none", "X": -35.5, "Y": 0.0})
    assert keeper_presence(placed, FIELD, HALVES) == {(1, "left"): 0.0}
    assert keeper_presence(placed.assign(Y=8.0), FIELD, HALVES) == {}


DATA = Path(os.environ.get("GAME_FILM_DATA") or "~/game-film-data").expanduser()


# The games are those of the README. Which folder holds each is not for a public repository, so
# FILM_GAME_A and FILM_GAME_B give the folders' names.
# The truth was labelled on the first version's frames, which differ by one in game A. The breaks are
# the times when hardly anybody is on the field.
@pytest.mark.local
@pytest.mark.parametrize(
    ("letter", "shift", "at_least", "pause"),
    [
        ("A", -1, 82.3, (1980, 2370)),
        ("B", 0, 97.2, (1830, 2130)),
    ],
)
def test_roles_agree_with_boxes_labelled_by_eye(letter, shift, at_least, pause):
    game = os.environ.get(f"FILM_GAME_{letter}")
    if not game:
        pytest.skip(f"FILM_GAME_{letter} does not say which game to use")
    steps, truth = DATA / game / "artifacts", DATA / "_truth" / f"{game}.parquet"
    if not (steps / "groups/sides.parquet").exists() or not truth.exists():
        pytest.skip("the game is not on this machine")
    settings = GameSettings.model_validate_json((DATA / game / "settings.json").read_text())
    field, camera = Field.of(settings.field), Camera.load(steps / "camera/camera.npz")
    people = pd.read_parquet(steps / "people/people.parquet")
    sides = pd.read_parquet(steps / "groups/sides.parquet")
    placed = place(assign_sides(split_tracks(people, sides), sides), camera)
    placed = placed.join(place_error(placed, camera))
    guess = find_halves(placed[field.contains(placed.X, placed.Y)])
    assert pause[0] <= guess.halftime_s <= pause[1]
    assert guess.us_defends_first == settings.halves.us_defends_first
    truth = pd.read_parquet(truth)
    truth["frame"] += shift
    told = HalvesGuess(settings.halves.halftime_s, settings.halves.us_defends_first, 1.0)
    for halves in (told, guess):
        roles = refine_roles(placed, field, halves)
        assert role_accuracy(roles, truth)["role_pct"] >= at_least
