import json
from pathlib import Path

from typer.testing import CliRunner

from video_worker.cli import app

# The video API checks settings against this copy. It is listed in the inputs of `test`.
COPY = Path(__file__).parents[2] / "video-api" / "settings.schema.json"


def test_settings_schema_json_is_what_film_schema_prints():
    printed = CliRunner().invoke(app, ["schema"])

    assert printed.exit_code == 0
    # Parsed, for the commit hook formats the file in its own way
    assert json.loads(COPY.read_text()) == json.loads(printed.stdout), (
        "run `nx export-schema soccer-stats-video-worker`"
    )
