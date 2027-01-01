import json

import httpx
import pytest
from fake_api import SCHEMA
from graphql import parse, validate

from video_worker import api as api_module
from video_worker.api import ApiError, ApiFault, LeaseLost, Unreachable, VideoApi, WrongToken
from video_worker.cache import Output, Record
from video_worker.steps import Progress, Question

TOKEN = "secret-worker-token"
URL = "http://api.test/api/graphql"


def answering(*answers):
    """An API client, and the requests it has made."""
    requests, left = [], list(answers)

    def handle(request):
        requests.append(request)
        answer = left.pop(0) if len(left) > 1 else left[0]
        if isinstance(answer, Exception):
            raise answer
        return answer

    return VideoApi(URL, TOKEN, httpx.MockTransport(handle)), requests


def ok(**data):
    return httpx.Response(200, json={"data": data})


def refusing(code):
    error = {"message": "no", "extensions": {"code": code}}
    return httpx.Response(200, json={"errors": [error], "data": None})


def sent(request) -> dict:
    return json.loads(request.content)["variables"]


def test_a_call_carries_the_token_and_has_time_limits():
    api, requests = answering(ok(registerWorker="id-1"))
    assert api.register_worker("film", {"steps": []}, ["cpu"]) == "id-1"
    assert requests[0].headers["authorization"] == f"Worker {TOKEN}"
    assert sent(requests[0]) == {"name": "film", "manifest": {"steps": []}, "resources": ["cpu"]}
    limits = requests[0].extensions["timeout"]
    assert set(limits) == {"connect", "read", "write", "pool"}
    assert all(0 < limit <= 5 for limit in limits.values())


@pytest.mark.parametrize(
    "answer",
    [
        httpx.ConnectError(f"with {TOKEN}"),
        httpx.ReadTimeout("slow"),
        httpx.LocalProtocolError(f"Illegal header value {TOKEN}"),
        httpx.Response(502, text="<html>Bad gateway</html>"),
        httpx.Response(503, json={"errors": [{"extensions": {"code": "BAD_USER_INPUT"}}]}),
        httpx.Response(200, text="<html>Welcome</html>"),
        httpx.Response(200, content=b"\xff\xfe"),
        httpx.Response(200, json=["a list"]),
        httpx.Response(200, json={"data": None}),
        httpx.Response(200, text="[" * 100_000),
    ],
)
def test_no_proper_answer_is_an_outage(answer):
    api, _ = answering(answer)
    with pytest.raises(Unreachable) as caught:
        api.release_step("lease")
    assert TOKEN not in str(caught.value)
    assert caught.value.__suppress_context__ or caught.value.__context__ is None


@pytest.mark.parametrize(
    ("answer", "kind", "code"),
    [
        (refusing("LEASE_LOST"), LeaseLost, None),
        (refusing("UNAUTHENTICATED"), WrongToken, "UNAUTHENTICATED"),
        (refusing("BAD_USER_INPUT"), ApiError, "BAD_USER_INPUT"),
        (refusing("UNKNOWN_WORKER"), ApiError, "UNKNOWN_WORKER"),
        (httpx.Response(413, json={"statusCode": 413}), ApiError, "TOO_LARGE"),
    ],
)
def test_a_refusal_says_which_kind(answer, kind, code):
    api, _ = answering(answer)
    with pytest.raises(kind) as caught:
        api.release_step("lease")
    assert type(caught.value) is kind
    assert getattr(caught.value, "code", None) == code


def test_a_claim_with_an_answer():
    asked = {
        "kind": "halves", "message": "When?", "pictures": ["a.jpg"], "details": {"agreement": 0.5},
        "proposed": None, "settingsPath": "halves", "answer": [1],
    }  # fmt: skip
    found = {
        "lease": "l", "runId": "r", "stepId": "halves", "version": 3, "force": True,
        "settings": {"game_id": "g"}, "answer": asked,
    }  # fmt: skip
    api, requests = answering(ok(claimStep=found), ok(claimStep=found | {"answer": None}))
    claim = api.claim_step("w", ["cpu"])
    assert sent(requests[0]) == {"workerId": "w", "free": ["cpu"]}
    assert (claim.lease, claim.run_id, claim.step_id) == ("l", "r", "halves")
    assert (claim.version, claim.force, claim.settings) == (3, True, {"game_id": "g"})
    assert claim.question == Question(
        "halves", "halves", ("a.jpg",), None, "halves", "When?", {"agreement": 0.5}
    )
    assert claim.answer == [1]
    assert api.claim_step("w", ["cpu"]).question is None


def test_nothing_to_claim_and_a_claim_that_makes_no_sense():
    api, _ = answering(ok(claimStep=None), ok(claimStep={"lease": "l"}))
    assert api.claim_step("w", ["cpu"]) is None
    with pytest.raises(Unreachable):
        api.claim_step("w", ["cpu"])


def test_progress():
    api, requests = answering(
        ok(reportProgress={"cancel": False}), ok(reportProgress={"cancel": True})
    )
    assert api.report_progress("l", None) is False
    assert api.report_progress("l", Progress(3, None, "half\0way")) is True
    api.report_progress("l", Progress(float("nan"), 5))
    api.report_progress("l", Progress(1, float("inf")))
    assert [sent(request)["progress"] for request in requests] == [
        None,
        {"done": 3.0, "total": None, "note": "halfway"},
        None,
        {"done": 1.0, "total": None, "note": ""},
    ]


def test_a_question_has_details_and_no_text_the_api_refuses():
    api, requests = answering(ok(askQuestion=True))
    question = Question("halves", "a", ("a.jpg",), {"b\0": "\ud800"}, "halves", "W\0hen?")
    api.ask_question("l", question)
    assert sent(requests[0])["question"] == {
        "kind": "halves",
        "message": "When?",
        "pictures": ["a.jpg"],
        "details": {},
        "proposed": {"b": "\ufffd"},
        "settingsPath": "halves",
    }


def test_a_result():
    api, requests = answering(ok(completeStep=True))
    outputs = {"out\udfff.txt": Output("sha", 5_000_000_000)}
    record = Record("key", "a", 1, "", "", outputs, {"x": 1.5, "y": float("nan")}, ["w\0arn"])
    api.complete_step("l", record, True, ["pictures/1.jpg"], ["No picture."])
    assert sent(requests[0])["result"] == {
        "reused": True,
        "cacheKey": "key",
        "outputs": [{"name": "out\ufffd.txt", "size": 5_000_000_000}],
        "measurements": {"x": 1.5, "y": None},
        "warnings": ["warn", "No picture."],
        "pictures": ["pictures/1.jpg"],
    }


def test_long_texts_for_people_are_cut():
    api, requests = answering(ok(failStep=True))
    api.fail_step("l", "short")
    api.fail_step("l", "x" * 5_000_000)
    api.ask_question("l", Question("halves", "a", (), None, "halves", "x" * 5_000_000))
    assert sent(requests[0])["error"] == "short"
    assert len(sent(requests[1])["error"]) == len(sent(requests[2])["question"]["message"]) == 1000


def test_what_is_not_json_is_refused_like_a_bad_report():
    api, requests = answering(ok(askQuestion=True))
    with pytest.raises(ApiError):
        api.ask_question("l", Question("halves", "a", (), {1, 2}, "halves"))
    assert requests == []


@pytest.mark.parametrize("token", ["", "two words", "line\nbreak", "caf\u00e9"])
def test_an_impossible_token_is_named_and_not_shown(token):
    with pytest.raises(ValueError, match="VIDEO_WORKER_TOKEN") as caught:
        VideoApi(URL, token)
    assert not token or token not in str(caught.value)


@pytest.mark.parametrize("url", ["", "localhost:3334", "ftp://host/a", "http://", "http://a:b:c"])
def test_an_impossible_address_is_named(url):
    with pytest.raises(ValueError, match="VIDEO_API_URL"):
        VideoApi(url, TOKEN)


@pytest.mark.parametrize(
    "answer",
    [
        refusing("INTERNAL_SERVER_ERROR"),
        refusing("SERVICE_UNAVAILABLE"),
        refusing(None),
        httpx.Response(200, json={"errors": ["no code"]}),
    ],
)
def test_an_error_inside_the_api_is_neither_an_outage_nor_a_refusal(answer):
    api, _ = answering(answer)
    with pytest.raises(ApiFault):
        api.release_step("lease")


DOCUMENTS = {
    name: text
    for name, text in vars(api_module).items()
    if isinstance(text, str) and text.startswith("mutation")
}


def test_there_are_eight_documents():
    assert len(DOCUMENTS) == 8


@pytest.mark.parametrize("name", DOCUMENTS)
def test_each_document_fits_the_schema_of_the_video_api(name):
    assert validate(SCHEMA, parse(DOCUMENTS[name])) == []
