"""Tiny steps that write text files."""

from film_core.settings import GameSettings
from video_worker.runner import run
from video_worker.steps import Step

GAME = "2030-01-02-home-rivals"


def settings(**changes) -> GameSettings:
    return GameSettings.model_validate(
        {
            "game_id": GAME,
            "sources": ["game.mp4"],
            "us": {"display_name": "Zebras"},
            "them": {"display_name": "Yaks", "numbers": [87]},
        }
        | changes
    )


def write(text: str = "same"):
    def run_step(ctx):
        ctx.output("out.txt").write_text(text)

    return run_step


def step(id, needs=(), run=None, **changes) -> Step:
    values = {
        "label": id.title(),
        "description": f"Makes {id}.",
        "outputs": ("out.txt",),
        "settings": (),
        "resource": "cpu",
        "version": 1,
    }
    return Step(id=id, needs=tuple(needs), run=run or write(id), **values | changes)


class Recorder:
    """Collects events, and which steps started."""

    def __init__(self):
        self.events = []

    def __call__(self, event):
        self.events.append(event)

    def changes(self) -> list[tuple[str, str]]:
        return [(e.step, str(e.state)) for e in self.events if e.progress is None]

    def started(self) -> list[str]:
        return [step for step, state in self.changes() if state == "RUNNING"]


def go(steps, storage, using=None, **options):
    """Run and return (result, recorder)."""
    seen = Recorder()
    return run(steps, using or settings(), storage, seen, **options), seen
