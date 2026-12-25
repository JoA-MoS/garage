import pytest
from fakes import GAME

from video_worker.storage import LocalStorage


@pytest.fixture
def storage(tmp_path, monkeypatch):
    monkeypatch.setenv("GAME_FILM_DATA", str(tmp_path))
    game = tmp_path / GAME
    game.mkdir()
    (game / "game.mp4").write_bytes(b"video")
    return LocalStorage.for_game(GAME)
