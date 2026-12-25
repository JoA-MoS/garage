"""From stretches of tracking to players: the same player until something speaks against it."""

from collections.abc import Callable
from itertools import pairwise

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment

from film_core.bench import drop_bench
from film_core.dedupe import drop_doubles
from film_core.field import Field
from film_core.field_track import retrack
from film_core.identity import carry_numbers
from film_core.numbers import LISTED, TEAM, shown_numbers
from film_core.schema import DET, FPS
from film_core.track_split import cut_on_reads

NO_PLAYERS = ("none", "staff", "ball")

# Seconds without a box after which a stretch ends and joining decides who goes on. In the two games
# this was measured on, 97% of the people followed over up to half a second had the same number
# before and after, and 72% of those followed over two to five seconds. Joining, which sees all that
# comes later, does better.
MEMORY = 0.5

# Where somebody is after a time not seen: about where they were last, give or take START metres
# and DRIFT more for each second, up to ANYWHERE. Judgements; the share of joins that shirt numbers
# confirm hardly changes for a START of 0.5-1.5, a DRIFT of 1.5-3 and 12 or 20 for ANYWHERE.
START, DRIFT, ANYWHERE = 1.0, 2.0, 12.0
FASTEST = 9.0  # metres a second, a sprint,
SLACK = 3.0  # and metres that both positions together may be wrong
LIKELY = 2.0  # times that give or take; farther only if there would be too many players otherwise
OTHER_JOB = 2.0  # cost if one is a keeper and the other is not
IMPOSSIBLE = 1e3  # more than all that a join can cost
AGREE = 0.5  # of the reads on a part must be the player's number

# A single read of the player's number does not count on a part with so many reads of one other
# number that was not accepted. Such reads alone do not make it wrong: a crest or half a number is
# read again and again from the side. In one of the two games this was measured on, six parts with a
# single read were of players with another number. 11 to 14 takes it from the two with most against
# them (14 and 15), and up to 13 also from one who did wear it. The other four have 2 to 7 against
# them, as many right ones have, so no limit finds them. A typed list of the team's numbers does.
OUTWEIGHED = 12
OVERLAP = 15  # frames that a part with a single read may share with one that has more


def build_tracks(
    placed: pd.DataFrame,
    reads: pd.DataFrame,
    field: Field,
    camera_m: tuple[float, float, float],
    per_side: int,
    halftime_s: float | None = None,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """The boxes of everybody on the field, with a `track_id` for each player.

    Where no number helps, a `track_id` is a best guess: with numbers hidden, only about 60% of the
    boxes were on the right person in the two games this was measured on. So it is not for counting
    anything per player where `num` is null.

    `frag_id` is the stretch of tracking without a break that a box belongs to, and `num` the
    number that is shown there (`player_numbers`). `placed` is what the step `halves` makes and
    `reads` has the columns of `schema.READS`.
    """
    people = drop_bench(placed, field)
    people = drop_doubles(people[~people.role.isin(NO_PLAYERS)])
    tracks = retrack(people, camera_m, MEMORY, halftime_s, on_progress)
    # Judged again on the longer tracks.
    tracks = cut_on_reads(drop_bench(tracks, field), reads)
    ids = carry_numbers(tracks, reads, halftime_s)
    if on_progress:
        on_progress(len(people), len(people))  # a chance to stop
    joined = join_players(tracks, ids, per_side, halftime_s)
    if on_progress:
        on_progress(len(people), len(people))
    return joined.assign(num=player_numbers(joined, reads))


def join_players(
    tracks: pd.DataFrame, ids: pd.DataFrame, per_side: int, halftime_s: float | None = None
) -> pd.DataFrame:
    """`tracks` with a player for `track_id`; the stretch it was is in `frag_id`.

    `ids` is what `carry_numbers` gives. Only stretches of one team are joined, over half-time only
    those that show the same number. Stretches go on from each other so that all together fit
    best and there are no more players than need be. Doubtful joins are made only to come down
    to `per_side` players. Nobody is joined to where they cannot have run, nor to another
    number.
    """
    result = tracks.assign(frag_id=tracks.track_id)
    parts = _parts(tracks, ids, halftime_s)
    pieces: list[tuple[str, list, int]] = []  # team, stretches and the number read, or 0
    for (team, _), own in parts.groupby(["team", "second_half"]):
        rows, costs = list(own.itertuples()), _join_costs(own)
        for chain in _chains(*costs, per_side):
            steps = [0.0, *(costs[0][pair] for pair in pairwise(chain))]
            pieces += [(team, *piece) for piece in _split([rows[i] for i in chain], steps)]
    person = _people(pieces, int(tracks.track_id.max()) + 1 if len(tracks) else 0)
    joined = tracks.track_id.map(person)
    result["track_id"] = joined.fillna(tracks.track_id).astype("int64")
    return result


def player_numbers(joined: pd.DataFrame, reads: pd.DataFrame) -> pd.Series:
    """The shirt number to show on each box of `joined`, null where it is not known.

    A number counts only for as long as the picture tracker kept its id (`cut_id`) too: where that
    one lost somebody, the stretch may have gone on with another person. On each such part the
    number must be read; gaps between parts are filled as in `numbers.shown_numbers`. A player
    has one number, the one shown longest. On their other parts one read of it is then enough,
    if it is at least half of what is accepted there and `OUTWEIGHED` does not speak against it.
    A filled gap, which has no read of its own, is not judged by `OUTWEIGHED`.
    At any moment only one of a team shows a number: the part with the most reads of it, and with
    as many the player who shows it longest. A part with a single read that shares more than
    `OVERLAP` frames with one that has more does not show it at any time.
    """
    players = joined[joined.role.isin(TEAM)]
    parts = players.assign(frag_id=players.groupby(["frag_id", "cut_id"]).ngroup())
    shown = shown_numbers(parts, reads).set_index("frag_id").num
    parts["num"] = parts.frag_id.map(shown).astype("Int64")
    length = parts.groupby(["track_id", "num"]).size().rename("length").reset_index()
    length = length.sort_values(["length", "num"], ascending=[False, True])
    own = parts.track_id.map(length.drop_duplicates("track_id").set_index("track_id").num)
    read = parts[DET].map(reads.set_index(DET).num)
    # Of the reads on each part, those that are the player's number: how many, and the share, null
    # without reads.
    agree = (read == own).astype("Float64").groupby(parts.frag_id)
    parts["reads"], share = agree.transform("sum"), agree.transform("mean")
    shows = ((parts.num == own) | (share >= AGREE)).fillna(False).astype(bool)
    shows &= (parts.reads != 1) | (_reads_against(parts, own, reads) < OUTWEIGHED)
    parts["num"] = own.where(shows)
    found = parts.dropna(subset="num")
    found = found.assign(team=found.role.map(TEAM))
    found = found[~found.frag_id.isin(_beaten(found))]
    found = found.assign(length=found.groupby("track_id").num.transform("size"))
    found = found.sort_values(["reads", "length", "track_id"], ascending=[False, False, True])
    found = found.drop_duplicates(["frame", "team", "num"])
    return found.num.reindex(joined.index).astype("Int64")


def _beaten(found: pd.DataFrame) -> list[int]:
    """The parts with a single read that share too many frames with a rival that has more."""
    where = ["frame", "team", "num"]
    single, more = (
        found.loc[rows, [*where, "frag_id"]] for rows in (found.reads == 1, found.reads > 1)
    )
    shared = single.merge(more, on=where, suffixes=("", "_rival"))
    shared = shared.groupby(["frag_id", "frag_id_rival"]).size()
    return shared.index[shared > OVERLAP].get_level_values("frag_id").unique().tolist()


def _reads_against(parts: pd.DataFrame, own: pd.Series, reads: pd.DataFrame) -> pd.Series:
    """For each box, how often its part has the other number most read there but not accepted."""
    maybe = reads[reads.num.isna() & (reads.conf > LISTED)]
    maybe = maybe[maybe.text.str.fullmatch(r"\d{1,2}") & (maybe.text != "1")]  # an arm looks like 1
    text = parts[DET].map(maybe.set_index(DET).text)
    other = text[text.notna() & (text != own.astype("string"))]
    most = other.groupby([parts.frag_id, other]).size().groupby(level=0).max()
    return parts.frag_id.map(most).fillna(0)


def _parts(tracks: pd.DataFrame, ids: pd.DataFrame, halftime_s: float | None) -> pd.DataFrame:
    players = tracks[tracks.role.isin(TEAM)]
    if "field_track" in players:
        players = players[players.field_track]
    players = players.assign(keeper=players.role.str.endswith("_gk"))
    rows = players.sort_values("frame", kind="stable").groupby("track_id")
    parts = rows.agg(
        role=("role", "first"), keeper=("keeper", "mean"),
        start=("frame", "first"), end=("frame", "last"),
        X0=("X", "first"), Y0=("Y", "first"), X1=("X", "last"), Y1=("Y", "last"),
    )  # fmt: skip
    parts["team"] = parts.pop("role").map(TEAM)
    parts["keeper"] = parts.keeper > 0.5
    parts["second_half"] = parts.start >= (np.inf if halftime_s is None else halftime_s * FPS)
    known = ids.set_index("track_id")
    parts["num"] = known.num.reindex(parts.index).fillna(0).astype(int)
    read = known.num[known.src == "read"]
    parts["read"] = read.reindex(parts.index).fillna(0).astype(int)
    return parts.sort_values("start", kind="stable")


def _join_costs(parts: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """How badly each stretch (column) fits after each other one (row), and if it is likely."""
    start, end = parts.start.to_numpy(), parts.end.to_numpy()
    first, last = parts[["X0", "Y0"]].to_numpy(float), parts[["X1", "Y1"]].to_numpy(float)
    num, keeper = parts.num.to_numpy(), parts.keeper.to_numpy()
    gap = (start[None] - end[:, None]) / FPS
    later = gap > 0
    gap = np.where(later, gap, 0)
    distance = np.linalg.norm(first[None] - last[:, None], axis=2)
    spread = np.minimum(START + DRIFT * gap, ANYWHERE)
    # The log-likelihood of being found there, so that of two that are as near the one lost for
    # the shorter time fits better.
    cost = (distance / spread) ** 2 / 2 + 2 * np.log(spread)
    cost += OTHER_JOB * (keeper[:, None] != keeper[None])
    possible = later & (distance <= SLACK + FASTEST * gap)
    possible &= (num[:, None] == num[None]) | (num[:, None] == 0) | (num[None] == 0)
    return np.where(possible, cost, IMPOSSIBLE), distance <= LIKELY * spread


def _chains(cost: np.ndarray, likely: np.ndarray, per_side: int) -> list[list[int]]:
    """Which stretches follow each other, as rows of `cost`."""
    after = _best_joins(np.where(likely, cost, IMPOSSIBLE))
    if len(cost) - len(after) > per_side:
        after = _best_joins(cost)
    chains = []
    for i in sorted(set(range(len(cost))) - set(after.values())):
        chain = [i]
        while chain[-1] in after:
            chain.append(after[chain[-1]])
        chains.append(chain)
    return chains


def _best_joins(cost: np.ndarray) -> dict[int, int]:
    """As many joins as possible, and of those the ones that cost least together."""
    before, after = linear_sum_assignment(cost)
    joined = cost[before, after] < IMPOSSIBLE
    return dict(zip(before[joined].tolist(), after[joined].tolist(), strict=True))


def _split(chain: list, costs: list[float]) -> list[tuple[list, int]]:
    """The chain cut at the weakest join between two different numbers read on it.

    `costs` are those of joining each stretch to the one before. Gives each piece's number, or 0.
    """
    pieces, start, last, num = [], 0, None, 0
    for i, part in enumerate(chain):
        if not part.read:
            continue
        if num and part.read != num:
            cut = last + 1 + int(np.argmax(costs[last + 1 : i + 1]))
            pieces.append((chain[start:cut], num))
            start = cut
        last, num = i, part.read
    return [*pieces, (chain[start:], num)]


def _people(pieces: list[tuple[str, list, int]], unused: int) -> dict[int, int]:
    """Stretch to player. Pieces with the same number are one player if nothing speaks against it."""
    person: dict[int, int] = {}
    known: dict[tuple[str, int], tuple[int, list]] = {}
    for team, parts, num in sorted(pieces, key=lambda piece: -len(piece[1])):
        player = unused
        if num:
            seen = known.setdefault((team, num), (unused, []))
            if _one_player([*seen[1], *parts]):
                player = seen[0]
                seen[1].extend(parts)
        unused += player == unused
        person.update((part.Index, player) for part in parts)
    return person


def _one_player(parts: list) -> bool:
    """Whether nobody would be in two places at once, or run faster than people can."""
    for a, b in pairwise(sorted(parts, key=lambda part: part.start)):
        gap = (b.start - a.end) / FPS
        distance = np.hypot(b.X0 - a.X1, b.Y0 - a.Y1)
        if gap <= 0 or distance > SLACK + FASTEST * gap:
            return False
    return True
