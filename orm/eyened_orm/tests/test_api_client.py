import pytest
import requests
from requests.adapters import HTTPAdapter

from eyened_orm import api_client
from eyened_orm.config import APISettings

LOGIN = "/api/auth/login"
IMAGES = "/api/images"


@pytest.mark.parametrize(
    "answers, requests_sent, status_code",
    [
        ([401, 200], [LOGIN, IMAGES, LOGIN, IMAGES], 200),
        ([401, 401], [LOGIN, IMAGES, LOGIN, IMAGES], 401),
        ([403], [LOGIN, IMAGES], 403),
    ],
    ids=["session-ended", "refused-twice", "action-refused"],
)
def test_the_client_logs_in_again_once_and_only_when_its_session_ended(
    monkeypatch, answers, requests_sent, status_code
):
    sent = []
    answers = iter(answers)

    def send(_adapter, request, **_kwargs):
        sent.append(request.path_url)
        response = requests.Response()
        response.status_code = 200 if request.path_url == LOGIN else next(answers)
        response.url = request.url
        response.request = request
        response._content = b""
        return response

    monkeypatch.setattr(HTTPAdapter, "send", send)
    settings = APISettings(
        url="http://server.test", username="alice", password="<password>"
    )
    monkeypatch.setattr(api_client, "load_api_settings", lambda: settings)

    response = api_client.APIClient().get(IMAGES)

    assert sent == requests_sent
    assert response.status_code == status_code
