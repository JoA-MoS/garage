"""Rings on the map where players were last seen, until something says that they are not there."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import NamedTuple

import numpy as np

from film_core.field import Field
from film_core.schema import FPS

LINKS, KEEPER_LINKS = 5.0, 8.0  # metres from a ring where somebody new is taken for its player
# Metres from a ring where a visible teammate is taken for its player.
TAKEN, KEEPER_TAKEN = 3.0, 6.0
BORDER = 4.0  # metres inside the view; who is lost further inside did not walk out of the picture
SHORT, LONG = 3.0, 90.0  # seconds that a ring lasts at most, for who is lost inside the view or not
SEEN_EMPTY, KEEPER_SEEN_EMPTY = 1.0, 1.5  # seconds the spot is in view with nobody there
IN_VIEW = 3.0  # metres inside the view from which the spot counts as seen
KEEPER_LINE = 3.0  # metres before the goal line where a keeper goes back to,
KEEPER_TIME = 5.0  # in about so many seconds
# They move sideways by this share of the ball's Y, and at most so many metres.
KEEPER_FOLLOWS, KEEPER_WIDEST = 0.25, 6.0
RUNS_ON = 1.0  # seconds that somebody is taken to run on


class Player(NamedTuple):
    track_id: int
    X: float
    Y: float
    vX: float
    vY: float
    team: str
    keeper: bool


@dataclass
class Ring:
    player: Player  # as last seen
    X: float
    Y: float
    since: float  # seconds
    longest: float
    side: float
    in_view: float = 0.0


class OffCamera:
    """Told what is seen frame after frame, it gives the rings."""

    def __init__(self, field: Field, per_side: int):
        self._field, self._per_side = field, per_side
        self._before: dict[int, Player] = {}
        self._rings: list[Ring] = []

    def update(
        self, t: float, players: Iterable[Player], view: np.ndarray, ball_y: float
    ) -> list[Ring]:
        """`view` (n, 2) are the corners of the ground in the picture, in field metres."""
        now = {player.track_id: player for player in players}
        for player in now.values():
            if player.track_id not in self._before:
                self._link(player)
        for player in self._before.values():
            if player.track_id not in now:
                self._add(player, t, view)
        self._before = now
        kept = [ring for ring in self._rings if self._stays(ring, t, now, view, ball_y)]
        self._rings = [ring for team in ("us", "them") for ring in self._most(team, kept, now)]
        return self._rings

    def _link(self, player: Player) -> None:
        """Somebody new near a ring of their team is its player, seen again."""
        near = []
        for i, ring in enumerate(self._rings):
            distance = np.hypot(ring.X - player.X, ring.Y - player.Y)
            reach = KEEPER_LINKS if ring.player.keeper else LINKS
            if ring.player.team == player.team and distance < reach:
                near.append((distance, i))
        if near:
            del self._rings[min(near)[1]]

    def _add(self, player: Player, t: float, view: np.ndarray) -> None:
        field = self._field
        X = float(np.clip(player.X, -field.half_length, field.half_length))
        Y = float(np.clip(player.Y, -field.half_width, field.half_width))
        lost_inside = depth_inside(view, X, Y) > BORDER and not player.keeper
        longest = SHORT if lost_inside else LONG
        self._rings.append(Ring(player, X, Y, t, longest, float(np.sign(X)) or 1.0))

    def _stays(self, ring: Ring, t, now, view, ball_y) -> bool:
        """Moves the ring, and says whether its player can still be there."""
        age, keeper = t - ring.since, ring.player.keeper
        if keeper:
            home = ring.side * (self._field.half_length - KEEPER_LINE)
            across = float(np.clip(ball_y * KEEPER_FOLLOWS, -KEEPER_WIDEST, KEEPER_WIDEST))
            ring.X += (home - ring.X) / (KEEPER_TIME * FPS)
            ring.Y += (across - ring.Y) / (KEEPER_TIME * FPS)
        elif age < RUNS_ON:
            ring.X += ring.player.vX * (1 - age / RUNS_ON) / FPS
            ring.Y += ring.player.vY * (1 - age / RUNS_ON) / FPS
        if not keeper and age > ring.longest:
            return False
        taken = KEEPER_TAKEN if keeper else TAKEN
        if age > 0.3 and any(
            other.team == ring.player.team and np.hypot(other.X - ring.X, other.Y - ring.Y) < taken
            for other in now.values()
        ):
            return False
        inside = depth_inside(view, ring.X, ring.Y) > IN_VIEW
        ring.in_view = ring.in_view + 1 / FPS if inside else 0.0
        return ring.in_view <= (KEEPER_SEEN_EMPTY if keeper else SEEN_EMPTY)

    def _most(self, team: str, rings: list[Ring], now: dict[int, Player]) -> list[Ring]:
        """No more than can play, with those who are seen: keepers first, then the latest."""
        own = [ring for ring in rings if ring.player.team == team]
        own.sort(key=lambda ring: (not ring.player.keeper, -ring.since))
        return own[: max(0, self._per_side - sum(p.team == team for p in now.values()))]


def depth_inside(corners: np.ndarray, x: float, y: float) -> float:
    """Metres from a point to the edge of a polygon (n, 2); negative outside of it."""
    if len(corners) < 3:
        return -1.0
    start = corners - (x, y)
    along = np.roll(start, -1, axis=0) - start
    size = (along**2).sum(axis=1)
    share = np.clip(-(start * along).sum(axis=1) / np.where(size > 0, size, 1), 0, 1)
    distance = np.sqrt(((start + share[:, None] * along) ** 2).sum(axis=1).min())
    x0, y0 = start.T
    x1, y1 = (start + along).T
    crosses = (y0 > 0) != (y1 > 0)
    slope = np.where(crosses, y1 - y0, 1)
    right = crosses & (x0 - y0 * (x1 - x0) / slope > 0)
    return float(distance if right.sum() % 2 else -distance)
