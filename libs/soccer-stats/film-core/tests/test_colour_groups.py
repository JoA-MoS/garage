"""Kit colours, with made-up shirts whose wearers are known."""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import adjusted_rand_score

from film_core.colour_groups import (
    _light,
    _near_in_time,
    apply_answers,
    classify,
    propose_groups,
    recall_names,
    split_group,
)
from film_core.schema import COLOURS, FPS, PEOPLE, SHARES
from film_core.settings import ColourGroup

GAME_S = 1500
DARK_SOCKS, AMBER_SOCKS = (40, 129, 127), (170, 138, 180)


def shares(**parts):
    return [parts.get(name, 0.0) for name in SHARES]


# Shirt in Lab, socks in Lab, shares of the shirt.
KITS = {
    "amber": ((170, 138, 185), AMBER_SOCKS, shares(h1=0.8, dark=0.2)),
    "navy": ((50, 130, 112), DARK_SOCKS, shares(h5=0.3, dark=0.7)),
    "green": ((150, 85, 170), DARK_SOCKS, shares(h3=0.9, dark=0.1)),
    "lavender": ((175, 140, 110), (175, 140, 112), shares(h6=0.7, light=0.3)),
    "pink": ((160, 170, 125), DARK_SOCKS, shares(h7=0.9, light=0.1)),
}


def game(tracks, seed=0, light=lambda s: 0.0, boxes=(600, 1800)):
    """`tracks`: (kit, how many). Returns samples, people and the kit of each track."""
    rng = np.random.default_rng(seed)
    samples, people, truth, det = [], [], {}, 0
    for kit, count in tracks:
        shirt, socks, parts = KITS[kit]
        # One kit's tracks are spread over the game, like everybody's.
        starts = (np.arange(count) + rng.uniform(0, 1, count)) / count * (GAME_S - 60)
        for start in starts:
            track = len(truth)
            truth[track] = kit
            n = int(rng.integers(*boxes))
            frames = int(start * FPS) // 10 * 10 + np.arange(n)
            wearer = rng.normal(0, [4, 1.2, 2], 3), rng.normal(0, [4, 1.2, 2], 3)
            height = rng.uniform(70, 140)
            for frame in frames[::10]:
                lighter = light(frame / FPS)
                lab = np.array(shirt) + wearer[0] + rng.normal(0, [5, 1.5, 2.5]) + [lighter, 0, 0]
                sock = np.array(socks) + wearer[1] + rng.normal(0, [8, 2, 4]) + [lighter, 0, 0]
                part = np.clip(np.array(parts) + rng.normal(0, 0.03, len(parts)), 0, None)
                samples.append((det + frame - frames[0], frame, track, *lab, *sock, True))
                samples[-1] += tuple(part / part.sum())
            box = np.tile([500, 400, 500 + height / 2, 400 + height], (n, 1))
            people.append(
                pd.DataFrame(box, columns=["x1", "y1", "x2", "y2"]).assign(
                    det=det + np.arange(n), frame=frames, t=frames / FPS, track_id=track
                )
            )
            det += n
    samples = pd.DataFrame(samples, columns=list(COLOURS)).astype(COLOURS)
    people = pd.concat(people, ignore_index=True).assign(conf=0.9, interpolated=False)
    return samples, people[list(PEOPLE)].astype(PEOPLE), pd.Series(truth)


ALL_KITS = [("amber", 60), ("navy", 60), ("green", 12), ("lavender", 5), ("pink", 3)]


def group_of(proposal, truth, kit):
    """The group most tracks of a kit are in."""
    return int(proposal.members[truth.index[truth == kit]].mode()[0])


def named(proposal, truth, **means):
    return [ColourGroup(id=group_of(proposal, truth, kit), means=m) for kit, m in means.items()]


def test_finds_five_kits():
    samples, people, truth = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    assert len(proposal.groups) == 5
    assert adjusted_rand_score(truth, proposal.members[truth.index]) > 0.98


def test_groups_are_ordered_by_time_and_carry_examples():
    samples, people, _ = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    assert [g.id for g in proposal.groups] == [0, 1, 2, 3, 4]
    shares = [g.share for g in proposal.groups]
    assert shares == sorted(shares, reverse=True) and 0.95 < sum(shares) <= 1
    track_of = people.set_index("det").track_id
    for group in proposal.groups:
        assert len(set(group.example_dets)) == len(group.example_dets) >= 3
        assert (proposal.members[track_of[group.example_dets]] == group.id).all()


def test_rare_keeper_shirt_is_not_swallowed():
    samples, people, truth = game([("amber", 150), ("navy", 147), ("lavender", 3)])
    proposal = propose_groups(samples, people)
    keeper = group_of(proposal, truth, "lavender")
    assert keeper >= 0
    assert set(proposal.members.index[proposal.members == keeper]) == set(
        truth.index[truth == "lavender"]
    )


def test_socks_separate_similar_shirts(monkeypatch):
    monkeypatch.setitem(KITS, "linesman", (KITS["amber"][0], DARK_SOCKS, KITS["amber"][2]))
    samples, people, truth = game([("amber", 40), ("linesman", 8), ("navy", 40)])
    proposal = propose_groups(samples, people)
    amber, linesman = (group_of(proposal, truth, kit) for kit in ("amber", "linesman"))
    if amber == linesman:
        proposal = split_group(proposal, amber)
        amber, linesman = (group_of(proposal, truth, kit) for kit in ("amber", "linesman"))
    assert amber != linesman
    yellow = truth[truth.isin(["amber", "linesman"])]
    right = proposal.members[yellow.index] == yellow.map({"amber": amber, "linesman": linesman})
    assert right.mean() > 0.95


def test_split_keeps_the_other_groups():
    samples, people, _ = game(ALL_KITS)
    before = propose_groups(samples, people)
    after = split_group(before, 1)
    assert [g.id for g in after.groups] == [0, 1, 2, 3, 4, 5]
    others = before.members != 1
    assert (after.members[others] == before.members[others]).all()
    assert set(after.members[~others]) == {1, 5}
    assert len({before.id, after.id, split_group(after, 5).id, split_group(before, 2).id}) == 4
    with pytest.raises(ValueError, match="no group"):
        split_group(before, 9)


def test_missing_socks_do_not_move_a_track():
    samples, people, truth = game(ALL_KITS)
    before = propose_groups(samples, people)
    bare = [truth.index[truth == kit][0] for kit in KITS]
    lost = samples.track_id.isin(bare)
    samples.loc[lost, ["sL", "sa", "sb"]] = np.nan
    samples.loc[lost, "sock_ok"] = False
    after = propose_groups(samples, people)
    assert after.members[bare].tolist() == before.members[bare].tolist()


def test_no_socks_at_all_still_gives_groups():
    samples, people, truth = game(ALL_KITS)
    samples[["sL", "sa", "sb"]] = np.nan
    samples["sock_ok"] = False
    proposal = propose_groups(samples, people)
    assert adjusted_rand_score(truth, proposal.members[truth.index]) > 0.98


def test_short_and_far_tracks_are_in_no_group_but_are_classified():
    samples, people, truth = game(ALL_KITS)
    short, far = truth.index[truth == "navy"][:2]
    first = people[people.track_id == short].det.iloc[:29]
    people = people[(people.track_id != short) | people.det.isin(first)]
    samples = samples[samples.det.isin(people.det)]
    people.loc[people.track_id == far, "y2"] = people.y1 + 55
    proposal = propose_groups(samples, people)
    assert proposal.members[[short, far]].tolist() == [-1, -1]
    sides = classify(samples, proposal, named(proposal, truth, amber="us", navy="them"))
    assert (sides[sides.track_id.isin([short, far])].means == "them").all()


def test_classify_names_every_sample():
    samples, people, truth = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    means = {"amber": "us", "navy": "them", "green": "official", "lavender": "us_gk",
             "pink": "them_gk"}  # fmt: skip
    sides = classify(samples, proposal, named(proposal, truth, **means))
    assert sides.columns.tolist() == ["det", "frame", "track_id", "means", "margin", "distance"]
    assert sides.det.tolist() == samples.det.tolist()
    assert (sides.means == sides.track_id.map(truth).map(means)).mean() > 0.99
    assert sides.margin.between(0, 1).all() and sides.margin.median() > 0.9


def test_two_groups_may_mean_the_same():
    samples, people, truth = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    sides = classify(samples, proposal, named(proposal, truth, amber="us", navy="them", pink="us"))
    pink = sides.track_id.map(truth) == "pink"
    assert (sides[pink].means == "us").mean() > 0.99


def test_a_track_that_changes_people_changes_side():
    samples, people, truth = game(ALL_KITS)
    # The box slid from one person to another halfway; most of the track is still navy.
    navy, amber = (truth.index[truth == kit][5] for kit in ("navy", "amber"))
    mine, other = (samples.index[samples.track_id == t] for t in (navy, amber))
    late = mine[int(0.7 * len(mine)) :]
    colours = list(COLOURS)[3:]
    samples.loc[late, colours] = samples.loc[other[: len(late)], colours].to_numpy()
    proposal = propose_groups(samples, people)
    sides = classify(samples, proposal, named(proposal, truth, amber="us", navy="them"))
    assert (sides.loc[late].means == "us").mean() > 0.95
    assert (sides.loc[mine.difference(late)].means == "them").mean() > 0.95


def test_group_only_applies_in_its_active_time():
    samples, people, truth = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    groups = named(proposal, truth, amber="us", navy="them", green="official", pink="them_gk")
    keeper = group_of(proposal, truth, "lavender")
    half = GAME_S / 2
    groups.append(ColourGroup(id=keeper, means="us_gk", active=[(0, half)]))
    sides = classify(samples, proposal, groups)
    lavender = sides.track_id.map(truth) == "lavender"
    early = sides.frame / FPS <= half
    assert (sides[lavender & early].means == "us_gk").mean() > 0.95
    assert (sides[lavender & ~early].means != "us_gk").all()
    assert lavender[~early].any()


@pytest.mark.parametrize("answer", [[], [None]])  # not answered yet, or left unnamed on purpose
def test_unnamed_group_gives_no_side(answer):
    samples, people, truth = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    groups = named(proposal, truth, amber="us", navy="them", lavender="us_gk", pink="them_gk")
    groups += [ColourGroup(id=group_of(proposal, truth, "green"), means=m) for m in answer]
    sides = classify(samples, proposal, groups)
    green = sides[sides.track_id.map(truth) == "green"]
    assert green.means.isna().mean() > 0.99
    assert (green[green.means.isna()].margin == 0).all()


def test_a_group_seen_long_ago_is_compared_by_its_closest_samples_only():
    # With all of them, a group seen for a minute would outvote one that is always there.
    seconds = np.arange(0, 4000, 0.5)
    always, early = np.arange(8000), np.arange(400)
    assert len(_near_in_time(always, seconds, 3000)) == 721
    assert sorted(_near_in_time(early, seconds, 3000)) == list(range(385, 400))
    assert len(_near_in_time(early, seconds, 100)) == 400


def test_the_tables_may_have_any_index():
    samples, people, _ = game(ALL_KITS)
    plain = propose_groups(samples, people)
    samples.index, people.index = np.zeros(len(samples), int), np.zeros(len(people), int)
    messy = propose_groups(samples, people)
    assert messy.id == plain.id
    assert [g.example_dets for g in messy.groups] == [g.example_dets for g in plain.groups]
    groups = [ColourGroup(id=0, means="us"), ColourGroup(id=1, means="them")]
    assert classify(samples, messy, groups).means.notna().any()


def test_nobody_named_gives_no_sides():
    samples, people, _ = game([("amber", 5), ("navy", 5)])
    sides = classify(samples, propose_groups(samples, people), [])
    assert len(sides) == len(samples)
    assert sides.means.isna().all() and (sides.margin == 0).all()


def test_slow_light_change_does_not_split_a_team():
    samples, people, truth = game(ALL_KITS, light=lambda s: 25 * s / GAME_S)
    proposal = propose_groups(samples, people)
    assert len(proposal.groups) == 5
    assert adjusted_rand_score(truth, proposal.members[truth.index]) > 0.98


def test_a_light_step_at_half_time_and_the_ends_of_the_video():
    # Clouds come over in the break; it is darker at the start and at the end.
    def light(second):
        return 25.0 * (second > GAME_S / 2) - 15.0 * (second < 150 or second > GAME_S - 150)

    samples, people, truth = game(ALL_KITS, light=light)
    seconds = samples.frame / FPS
    want = seconds.map(light)
    wrong = pd.Series(_light(samples), index=samples.index) - want
    wrong = (wrong - wrong.median()).abs()
    assert wrong[(seconds - GAME_S / 2).abs().between(20, 90)].max() < 8
    assert wrong[seconds < 40].median() < 6 and wrong[seconds > GAME_S - 60].median() < 6
    proposal = propose_groups(samples, people)
    assert len(proposal.groups) == 5
    assert adjusted_rand_score(truth, proposal.members[truth.index]) > 0.98


def between(one, other, share):
    """A kit `share` of the way from one to another, as of a track that changes people."""
    parts = zip(KITS[one], KITS[other], strict=True)
    return tuple(tuple(np.array(a) * (1 - share) + np.array(b) * share) for a, b in parts)


@pytest.mark.parametrize(
    ("teams", "bridge"),
    [((60, 60), 45), ((150, 15), 45), ((20, 110), 45), ((12, 12), 30)],
    ids=["even", "mostly amber", "mostly navy", "few tracks"],
)
def test_tracks_between_two_teams_do_not_join_them(monkeypatch, teams, bridge):
    # The other shirts matter: next to them the two teams and what is between look like one group.
    kits = [("amber", teams[0]), ("navy", teams[1]), ("green", 12), ("pink", 6)]
    for i in range(bridge):
        name = f"between {i}"
        monkeypatch.setitem(KITS, name, between("amber", "navy", (i + 1) / (bridge + 1)))
        kits.append((name, 1))
    samples, people, truth = game(kits, boxes=(200, 300))
    proposal = propose_groups(samples, people)
    amber, navy = (group_of(proposal, truth, kit) for kit in ("amber", "navy"))
    assert amber != navy and min(amber, navy) >= 0
    for kit, group in (("amber", amber), ("navy", navy)):
        assert (proposal.members[truth.index[truth == kit]] == group).mean() > 0.9


def test_one_kit_worn_by_nearly_everybody_stays_one_group():
    samples, people, truth = game([("amber", 120), ("pink", 6)])
    proposal = propose_groups(samples, people)
    assert len(proposal.groups) == 2
    assert adjusted_rand_score(truth, proposal.members[truth.index]) > 0.95


def test_a_stranger_shows_in_the_distance(monkeypatch):
    # Too far away to make a group, and dressed like nobody else.
    monkeypatch.setitem(KITS, "keeper", ((230, 128, 128), (230, 128, 128), shares(light=1)))
    samples, people, truth = game([*ALL_KITS, ("keeper", 1)])
    people.loc[people.track_id == truth.index[-1], "y2"] = people.y1 + 50
    proposal = propose_groups(samples, people)
    sides = classify(samples, proposal, named(proposal, truth, amber="us", navy="them"))
    away = sides.distance.groupby(sides.track_id).median()
    assert away[truth.index[-1]] > 3
    assert away.drop(truth.index[-1]).max() < 1.5
    unnamed = classify(samples, proposal, [])
    np.testing.assert_allclose(unnamed.distance, sides.distance)


def test_an_ungrouped_track_does_not_change_the_id():
    samples, people, truth = game(ALL_KITS)
    more, more_people, _ = game([("navy", 1)], seed=5, boxes=(20, 21))
    for table in (more, more_people):
        table["track_id"] = len(truth)
        table["det"] += people.det.max() + 1
    alone = propose_groups(samples, people)
    both = propose_groups(pd.concat([samples, more]), pd.concat([people, more_people]))
    assert both.members[len(truth)] == -1
    assert both.id == alone.id


def test_answers_are_only_used_for_the_groups_they_were_given_for():
    samples, people, _ = game(ALL_KITS)
    proposal = propose_groups(samples, people)
    names = [ColourGroup(id=i, means="us") for i in range(6)]
    same = apply_answers(proposal, names, [], proposal.id)
    assert same.named == names and same.chain == [proposal.id] and not same.outdated
    after = split_group(proposal, 1)
    # Given before the split: both parts of group 1 have no name yet.
    early = apply_answers(proposal, names, [1], proposal.id)
    assert early.chain == [proposal.id, after.id] and early.proposal.id == after.id
    assert [group.id for group in early.named] == [0, 2, 3, 4]
    assert apply_answers(proposal, names, [1], after.id).named == names
    for splits, given_for in [
        ([], "other"),
        ([], None),
        ([], after.id),
        ([2], after.id),
        ([9], "x"),
    ]:
        other = apply_answers(proposal, names, splits, given_for)
        assert other.named == [] and other.splits == [] and other.outdated
        assert other.proposal.id == proposal.id
    assert not apply_answers(proposal, [], [], None).outdated


def test_names_are_recalled_by_colour():
    samples, people, truth = game(ALL_KITS)
    before = propose_groups(samples, people)
    old = [
        ColourGroup(id=g.id, means=means, centre=g.centre.tolist())
        for g, means in zip(before.groups, ["us", "them", "official", None, "them_gk"], strict=True)
    ]
    meant = {truth[before.members[before.members == g.id].index[0]]: g.means for g in old}
    # Fewer amber tracks, so the groups change places; pink is gone, and white is new.
    fewer = truth.index[(truth != "amber") | (truth.index % 3 == 0)]
    fewer = fewer[truth[fewer] != "pink"]
    after = propose_groups(
        samples[samples.track_id.isin(fewer)], people[people.track_id.isin(fewer)]
    )
    assert after.id != before.id
    names = recall_names(after, old)
    for kit in ("amber", "navy", "green", "lavender"):
        assert names[group_of(after, truth[fewer], kit)] == meant[kit]
    assert recall_names(before, [old[0]]) == {0: "us"}
    assert recall_names(before, [ColourGroup(id=0, means="us")]) == {}


def test_ids_are_stable_between_runs():
    samples, people, _ = game(ALL_KITS)
    one = propose_groups(samples, people)
    mixed = np.random.default_rng(1).permutation(len(samples))
    two = propose_groups(samples.iloc[mixed], people.sample(frac=1, random_state=2))
    assert one.id == two.id
    pd.testing.assert_series_equal(one.members, two.members)
    assert [g.example_dets for g in one.groups] == [g.example_dets for g in two.groups]


def test_the_id_changes_with_the_groups():
    samples, people, _ = game(ALL_KITS)
    fewer = people[people.track_id != people.track_id.max()]
    left = samples[samples.track_id != people.track_id.max()]
    assert propose_groups(samples, people).id != propose_groups(left, fewer).id


def test_no_usable_track_gives_no_groups():
    samples, people, _ = game([("amber", 2)], boxes=(10, 20))
    proposal = propose_groups(samples, people)
    assert proposal.groups == [] and (proposal.members == -1).all()
    empty = propose_groups(samples.iloc[:0], people.iloc[:0])
    assert empty.groups == [] and classify(samples.iloc[:0], empty, []).empty


DATA = Path(os.environ.get("GAME_FILM_DATA") or "~/game-film-data").expanduser()
GAMES = sorted(DATA.glob("*/artifacts/colours/colours.parquet"))


@pytest.mark.local
@pytest.mark.skipif(not GAMES, reason="no game has its colours read")
@pytest.mark.parametrize("path", GAMES, ids=range(len(GAMES)))
def test_real_teams_stay_apart_in_any_part_of_the_game(path):
    samples = pd.read_parquet(path)
    people = pd.read_parquet(path.parent.parent / "people" / "people.parquet")
    whole = propose_groups(samples, people).members
    rng = np.random.default_rng(0)
    ids, end = whole.index.to_numpy(), samples.frame.max()
    draws = [rng.choice(ids, int(share * len(ids)), False) for share in [0.9] * 20 + [0.7] * 10]
    parts = [samples.track_id.isin(some) for some in draws]
    parts += [samples.frame.between(a * end, b * end) for a, b in [(0, 0.5), (0.5, 1)]]
    parts += [samples.frame.between(i * end / 4, (i + 1) * end / 4) for i in range(4)]
    for i, part in enumerate(parts):
        some = samples[part]
        first, last = some.frame.min(), some.frame.max()
        near = people.track_id.isin(some.track_id) & people.frame.between(first, last)
        members = propose_groups(some, people[near]).members
        home = [
            members[whole[members.index] == team].loc[lambda m: m >= 0].mode() for team in (0, 1)
        ]
        assert home[0][0] != home[1][0], f"part {i}"
