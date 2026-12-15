"""Login sessions, tested as a browser or a script sees them.

Most tests keep a copy of a token and send that, because the test browser drops
its cookie at logout and replaces it at login.
"""
from datetime import datetime, timedelta, timezone
from hashlib import pbkdf2_hmac

import pytest
import requests
from fastapi.testclient import TestClient
from rq.exceptions import NoSuchJobError
from rq.job import Job
from sqlalchemy import event, select, update

from eyened_orm import Creator, LoginSession
from eyened_orm.importer.image_importer import ImageImporter
from eyened_orm.utils.db_users import create_user
from eyened_orm.utils.factories import make_project

from server.services.audit_service import AuditService

SUB = "sub-1f2e3d"


@pytest.fixture()
def alice(session):
    """A password account that is also linked to the fake SSO provider."""
    creator = create_user(
        session, "alice", "alice-pw", employee_identifier=f"oidc:sub:{SUB}"
    )
    creator_id = creator.CreatorID
    session.commit()
    return creator_id


def _password_login(client, **body):
    response = client.post(
        "/auth/login", json={"username": "alice", "password": "alice-pw", **body}
    )
    assert response.status_code == 200, response.text
    return response


def _sso_login(client, oidc_provider):
    oidc_provider.id_token_claims = oidc_provider.userinfo = {"sub": SUB}
    response = oidc_provider.login(client)
    assert response.status_code == 200, response.text
    return response


def _script_login(client, username="alice", password="alice-pw"):
    """Log in as a script does; return the token."""
    response = client.post(
        "/auth/token", json={"username": username, "password": password}
    )
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def _bearer(token):
    return {"Authorization": f"Bearer {token}"}


def _me(client, token):
    """Status of a request that carries this copy of a token."""
    return client.get("/auth/me", headers=_bearer(token)).status_code


def _use_environment(monkeypatch, **variables):
    """Run the server with these environment variables set."""
    from server.config import Settings

    for name, value in variables.items():
        monkeypatch.setenv(name, value)
    # Settings are read once at import, so read them again with the variables set.
    for module in ("routes.auth", "services.auth_service", "services.current_user"):
        monkeypatch.setattr(f"server.{module}.settings", Settings())


def test_logout_ends_only_the_session_of_this_browser(client_anonymous, alice):
    browser_token = _password_login(client_anonymous).cookies["eyened_session"]
    other_token = _script_login(client_anonymous)
    assert _me(client_anonymous, browser_token) == 200  # control

    response = client_anonymous.post("/auth/logout")

    assert response.status_code == 200
    assert "eyened_session" not in client_anonymous.cookies
    assert _me(client_anonymous, browser_token) == 401
    assert _me(client_anonymous, other_token) == 200


def test_logout_with_a_header_ends_the_session_in_the_header(client_anonymous, alice):
    browser_token = _password_login(client_anonymous).cookies["eyened_session"]
    script_token = _script_login(client_anonymous)

    response = client_anonymous.post("/auth/logout", headers=_bearer(script_token))

    assert response.status_code == 200
    assert _me(client_anonymous, script_token) == 401
    assert _me(client_anonymous, browser_token) == 200


@pytest.mark.parametrize("cookie", [None, "not-a-session"], ids=["no-cookie", "unknown"])
def test_logout_without_a_session_still_clears_the_cookie(client_anonymous, cookie):
    if cookie:
        client_anonymous.cookies.set("eyened_session", cookie)

    response = client_anonymous.post("/auth/logout")

    assert response.status_code == 200
    [set_cookie] = response.headers.get_list("set-cookie")
    assert set_cookie.startswith('eyened_session="";')
    assert "Max-Age=0" in set_cookie


def test_the_header_is_read_before_the_cookie(client_anonymous, session, alice):
    create_user(session, "bob", "bob-pw")
    session.commit()
    _password_login(client_anonymous)
    bob = _bearer(_script_login(client_anonymous, "bob", "bob-pw"))

    assert client_anonymous.get("/auth/me").json()["username"] == "alice"
    assert client_anonymous.get("/auth/me", headers=bob).json()["username"] == "bob"
    # A header that is no login is refused, whatever the cookie holds.
    assert _me(client_anonymous, "not-a-session") == 401


# 2592000 seconds is 30 days. Without Max-Age the cookie goes when the browser closes.
@pytest.mark.parametrize(
    "login, lifetime",
    [("ticked", {"Max-Age=2592000"}), ("sso", {"Max-Age=2592000"}), ("unticked", set())],
)
@pytest.mark.parametrize("secure", [False, True], ids=["http", "https"])
def test_a_login_sets_one_session_cookie(
    client_anonymous, alice, oidc_provider, monkeypatch, login, lifetime, secure
):
    if secure:
        import server.routes.auth as auth

        # Settings is frozen: replace the module's object rather than patch a field.
        monkeypatch.setattr(
            auth, "settings", auth.settings.model_copy(update={"cookie_secure": True})
        )
        client_anonymous.base_url = "https://testserver"

    if login == "sso":
        response = _sso_login(client_anonymous, oidc_provider)
    else:
        response = _password_login(client_anonymous, remember_me=login == "ticked")

    # SSO also clears its own two short-lived cookies.
    [cookie] = [
        header
        for header in response.headers.get_list("set-cookie")
        if not header.startswith("oidc_")
    ]
    name_and_value, *attributes = cookie.split("; ")
    assert name_and_value.startswith("eyened_session=")
    assert set(attributes) == {
        "HttpOnly",
        "Path=/",
        "SameSite=strict",
        *lifetime,
        *({"Secure"} if secure else ()),
    }


@pytest.mark.parametrize("login", ["password", "sso"])
def test_a_new_login_ends_the_one_this_browser_had(
    client_anonymous, alice, oidc_provider, login
):
    old_token = _password_login(client_anonymous).cookies["eyened_session"]
    other_token = _script_login(client_anonymous)
    assert _me(client_anonymous, old_token) == 200  # control

    if login == "password":
        _password_login(client_anonymous)
    else:
        _sso_login(client_anonymous, oidc_provider)

    assert _me(client_anonymous, old_token) == 401
    assert _me(client_anonymous, other_token) == 200
    assert client_anonymous.get("/auth/me").status_code == 200


def test_a_refused_login_leaves_the_current_one(client_anonymous, alice):
    _password_login(client_anonymous)

    refused = client_anonymous.post(
        "/auth/login", json={"username": "alice", "password": "wrong"}
    )

    assert refused.status_code == 401
    assert client_anonymous.get("/auth/me").status_code == 200


@pytest.mark.parametrize(
    "max_age_days, days_since_login, status_code",
    [(None, 29, 200), (None, 31, 401), ("10", 9, 200), ("10", 11, 401)],
)
def test_a_session_ends_a_fixed_time_after_login(
    client_anonymous, session, alice, monkeypatch, max_age_days, days_since_login, status_code
):
    """30 days, or what EYENED_API_SESSION_MAX_AGE_DAYS says."""
    if max_age_days:
        _use_environment(monkeypatch, EYENED_API_SESSION_MAX_AGE_DAYS=max_age_days)
    token = _script_login(client_anonymous)

    session.scalars(select(LoginSession)).one().EndDate -= timedelta(days=days_since_login)
    session.commit()

    assert _me(client_anonymous, token) == status_code


def _log_in(client, oidc_provider, login):
    """Log in this way; return the token."""
    if login == "script":
        return _script_login(client)
    if login == "sso":
        response = _sso_login(client, oidc_provider)
    else:
        response = _password_login(client, remember_me=login == "ticked")
    return response.cookies["eyened_session"]


def _pass_time_without_activity(session, quiet):
    """Move the last activity of every session back, and nothing else."""
    for login in session.scalars(select(LoginSession)):
        login.LastActivity -= quiet
    session.commit()


MINUTE = timedelta(minutes=1)


@pytest.mark.parametrize(
    "login, environment, limit",
    [
        ("unticked", {}, timedelta(minutes=60)),
        ("script", {}, timedelta(minutes=60)),
        ("ticked", {}, timedelta(days=7)),
        ("sso", {}, timedelta(days=7)),
        ("script", {"EYENED_API_SESSION_SHORT_IDLE_MINUTES": "10"}, timedelta(minutes=10)),
        ("ticked", {"EYENED_API_SESSION_IDLE_DAYS": "2"}, timedelta(days=2)),
    ],
)
@pytest.mark.parametrize(
    "past_limit, status_code", [(-MINUTE, 200), (MINUTE, 401)], ids=["inside", "past"]
)
def test_a_session_ends_after_a_time_without_activity(
    client_anonymous, session, alice, oidc_provider, monkeypatch,
    login, environment, limit, past_limit, status_code,
):
    if environment:
        _use_environment(monkeypatch, **environment)
    token = _log_in(client_anonymous, oidc_provider, login)

    _pass_time_without_activity(session, limit + past_limit)

    assert _me(client_anonymous, token) == status_code


def test_activity_extends_a_session(client_anonymous, session, alice):
    token = _script_login(client_anonymous)

    _pass_time_without_activity(session, 40 * MINUTE)
    assert _me(client_anonymous, token) == 200
    _pass_time_without_activity(session, 40 * MINUTE)

    assert _me(client_anonymous, token) == 200


def test_a_request_that_fails_in_the_route_counts_as_activity(
    client_anonymous, session, alice
):
    token = _script_login(client_anonymous)

    _pass_time_without_activity(session, 40 * MINUTE)
    refused = client_anonymous.post(
        "/auth/change-password",
        json={"old_password": "alice-pw", "new_password": "short"},
        headers=_bearer(token),
    )
    assert refused.status_code == 400
    _pass_time_without_activity(session, 40 * MINUTE)

    assert _me(client_anonymous, token) == 200


def test_activity_is_saved_once_a_minute_and_leaves_the_end_date(
    client_anonymous, session, alice
):
    token = _script_login(client_anonymous)
    _pass_time_without_activity(session, 40 * MINUTE)
    stored = select(LoginSession.LastActivity, LoginSession.EndDate)
    before = session.execute(stored).one()

    assert _me(client_anonymous, token) == 200
    first = session.execute(stored).one()
    assert _me(client_anonymous, token) == 200
    second = session.execute(stored).one()

    assert first.LastActivity > before.LastActivity
    assert second.LastActivity == first.LastActivity
    assert second.EndDate == before.EndDate


def test_saving_activity_does_not_bring_back_an_ended_session(
    client_anonymous, session, alice
):
    token = _script_login(client_anonymous)
    _pass_time_without_activity(session, 40 * MINUTE)
    ended = []

    def end_the_session_first(conn, _cursor, statement, *_args):
        """Log out elsewhere, between this request's check and its save."""
        if statement.startswith("UPDATE") and not ended:
            ended.append(conn.exec_driver_sql('DELETE FROM "LoginSession"').rowcount)

    event.listen(session.get_bind(), "before_cursor_execute", end_the_session_first)
    try:
        # This request passed its check before the session ended.
        assert _me(client_anonymous, token) == 200
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", end_the_session_first)

    assert ended == [1]
    assert _me(client_anonymous, token) == 401


@pytest.mark.parametrize("login", ["unticked", "script", "sso"])
def test_a_login_deletes_the_expired_sessions_of_its_account(
    client_anonymous, session, alice, oidc_provider, login
):
    bob = create_user(session, "bob", "bob-pw").CreatorID
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    def add(name, creator_id, *, remember, quiet, left=timedelta(days=1)):
        session.add(
            LoginSession(
                TokenHash=name,
                CreatorID=creator_id,
                Remember=remember,
                LastActivity=now - quiet,
                EndDate=now + left,
            )
        )

    add("ticked, quiet", alice, remember=True, quiet=timedelta(days=8))
    add("unticked, quiet", alice, remember=False, quiet=61 * MINUTE)
    add("ticked, past its end", alice, remember=True, quiet=MINUTE, left=-MINUTE)
    add("ticked, valid", alice, remember=True, quiet=61 * MINUTE)
    add("unticked, valid", alice, remember=False, quiet=59 * MINUTE)
    add("bob, quiet", bob, remember=False, quiet=61 * MINUTE)
    session.commit()

    _log_in(client_anonymous, oidc_provider, login)

    left = [name for name in session.scalars(select(LoginSession.TokenHash)) if "," in name]
    assert sorted(left) == ["bob, quiet", "ticked, valid", "unticked, valid"]


@pytest.mark.parametrize("minutes, seconds", [(None, 3600), ("10", 600)])
def test_a_script_is_told_its_time_without_activity(
    client_anonymous, alice, monkeypatch, minutes, seconds
):
    if minutes:
        _use_environment(monkeypatch, EYENED_API_SESSION_SHORT_IDLE_MINUTES=minutes)

    response = client_anonymous.post(
        "/auth/token", json={"username": "alice", "password": "alice-pw"}
    )

    assert response.json()["expires_in"] == seconds


def test_the_import_script_gets_the_short_limit(
    client_anonymous, session, alice, monkeypatch
):
    from server.main import app

    # The importer talks to this app instead of a server on the network.
    monkeypatch.setattr(requests, "Session", lambda: TestClient(app))
    importer = ImageImporter("alice", "alice-pw", "http://testserver")
    token = importer._session.cookies["eyened_session"]
    assert _me(client_anonymous, token) == 200  # control

    _pass_time_without_activity(session, 61 * MINUTE)

    assert _me(client_anonymous, token) == 401


def test_nothing_in_the_table_works_as_a_login(client_anonymous, session, alice):
    token = _script_login(client_anonymous)
    assert _me(client_anonymous, token) == 200  # control

    row = session.execute(select(LoginSession.__table__)).one()

    assert row.CreatorID == alice  # control: this is the session's row
    for value in row:
        assert _me(client_anonymous, value) == 401, value


def test_a_deleted_account_takes_its_sessions_with_it(client_anonymous, session, alice):
    token = _script_login(client_anonymous)
    assert _me(client_anonymous, token) == 200  # control

    session.delete(session.get(Creator, alice))
    session.commit()

    assert _me(client_anonymous, token) == 401
    assert session.scalars(select(LoginSession)).all() == []


def test_the_import_status_route_refuses_a_deactivated_account(
    client_anonymous, session, alice, monkeypatch
):
    """The one route besides /auth/me that reads no project access."""

    def no_such_job(*_args, **_kwargs):
        raise NoSuchJobError

    monkeypatch.setattr(Job, "fetch", no_such_job)  # no Redis in tests
    headers = _bearer(_script_login(client_anonymous))
    url = "/import/status/any-id"
    assert client_anonymous.get(url, headers=headers).status_code == 200  # control

    session.get(Creator, alice).Inactive = True
    session.commit()

    assert client_anonymous.get(url, headers=headers).status_code == 401


@pytest.mark.parametrize("route", ["data", "thumbnail"])
def test_the_image_routes_refuse_a_request_without_a_login(client_anonymous, route):
    assert client_anonymous.get(f"/images/any-id/{route}").status_code == 401


def test_the_cookie_name_follows_its_setting(client_anonymous, alice, monkeypatch):
    _use_environment(monkeypatch, EYENED_API_SESSION_COOKIE_NAME="second_installation")

    first_token = _password_login(client_anonymous).cookies["second_installation"]
    assert client_anonymous.get("/auth/me").status_code == 200

    second_token = _password_login(client_anonymous).cookies["second_installation"]
    assert _me(client_anonymous, first_token) == 401

    client_anonymous.post("/auth/logout")
    assert _me(client_anonymous, second_token) == 401
    assert list(client_anonymous.cookies) == []


@pytest.mark.parametrize("login", ["password", "script", "sso"])
def test_a_session_is_committed_before_the_response_starts(
    client_anonymous, session, alice, oidc_provider, monkeypatch, login
):
    """The next request, on another connection, has to find the session."""
    events = []
    commit = session.commit

    def recording_commit():
        commit()
        events.append("commit")

    async def recording_app(scope, receive, send):
        async def recording_send(message):
            if message["type"] == "http.response.start":
                events.append("response")
            await send(message)

        await client_anonymous.app(scope, receive, recording_send)

    monkeypatch.setattr(session, "commit", recording_commit)
    browser = TestClient(recording_app)

    if login == "password":
        _password_login(browser)
    elif login == "script":
        _script_login(browser)
    else:
        _sso_login(browser, oidc_provider)

    # SSO makes one request before this one, for the address of the provider.
    assert events[-2:] == ["commit", "response"]


_NEW_PASSWORD = "correct horse battery staple"


def _change_password(client, headers=None):
    return client.post(
        "/auth/change-password",
        json={"old_password": "alice-pw", "new_password": _NEW_PASSWORD},
        headers=headers,
    )


@pytest.mark.parametrize("caller", ["browser", "script"])
def test_changing_your_password_ends_your_other_sessions(
    client_anonymous, session, alice, caller
):
    create_user(session, "bob", "bob-pw")
    session.commit()
    browser_token = _password_login(client_anonymous).cookies["eyened_session"]
    script_token = _script_login(client_anonymous)
    bob_token = _script_login(client_anonymous, "bob", "bob-pw")
    if caller == "browser":
        own, other, headers = browser_token, script_token, None
    else:
        own, other, headers = script_token, browser_token, _bearer(script_token)
    assert _me(client_anonymous, other) == 200  # control

    response = _change_password(client_anonymous, headers)

    assert response.status_code == 200, response.text
    assert _me(client_anonymous, own) == 200
    assert _me(client_anonymous, other) == 401
    assert _me(client_anonymous, bob_token) == 200


def test_a_password_change_that_fails_halfway_changes_nothing(
    client_anonymous, alice, monkeypatch
):
    other_token = _script_login(client_anonymous)
    _password_login(client_anonymous)

    def failing_record(*_args, **_kwargs):
        raise RuntimeError("no audit row")

    with monkeypatch.context() as patch:
        patch.setattr(AuditService, "record", failing_record)
        with pytest.raises(RuntimeError, match="no audit row"):
            _change_password(client_anonymous)

    assert _me(client_anonymous, other_token) == 200
    _script_login(client_anonymous)  # the old password still works


@pytest.fixture()
def admin(client_anonymous, session):
    """The request headers of a logged-in administrator."""
    create_user(session, "root", "root-pw").IsAdmin = True
    session.commit()
    return _bearer(_script_login(client_anonymous, "root", "root-pw"))


def test_a_password_reset_ends_all_sessions_of_that_account(
    client_anonymous, alice, admin
):
    tokens = [_script_login(client_anonymous) for _ in range(2)]
    assert [_me(client_anonymous, token) for token in tokens] == [200, 200]  # control

    response = client_anonymous.put(
        f"/admin/users/{alice}/password", json={"password": _NEW_PASSWORD}, headers=admin
    )

    assert response.status_code == 204, response.text
    assert [_me(client_anonymous, token) for token in tokens] == [401, 401]
    assert client_anonymous.get("/auth/me", headers=admin).status_code == 200


def test_a_reactivated_account_has_to_log_in_again(client_anonymous, alice, admin):
    token = _script_login(client_anonymous)

    for active in (False, True):
        response = client_anonymous.put(
            f"/admin/users/{alice}/active", json={"active": active}, headers=admin
        )
        assert response.status_code == 200, response.text

    assert _me(client_anonymous, token) == 401
    assert _me(client_anonymous, _script_login(client_anonymous)) == 200
    assert client_anonymous.get("/auth/me", headers=admin).status_code == 200


def test_a_membership_change_ends_no_session(client_anonymous, session, alice, admin):
    project_id = make_project(session, "A").ProjectID
    session.commit()
    token = _script_login(client_anonymous)

    response = client_anonymous.put(
        f"/admin/projects/{project_id}/members/{alice}",
        json={"role": "grader"},
        headers=admin,
    )

    assert response.status_code == 200, response.text
    assert _me(client_anonymous, token) == 200


def _change_during_login(monkeypatch, session, login, **columns):
    """Change alice's row after her login is checked, before her session starts."""
    import server.routes.auth as routes
    import server.services.auth_service as service

    module, name = {
        "sso": (routes, "check_oidc_login"),
        "legacy": (service, "pbkdf2_hmac"),
    }.get(login, (service, "verify_password"))
    check = getattr(module, name)

    def check_then_change(*args, **kwargs):
        result = check(*args, **kwargs)
        # On the table, so that the loaded Creator keeps its old values, as it
        # does when the change comes from another connection.
        session.execute(
            update(Creator.__table__)
            .where(Creator.__table__.c.CreatorName == "alice")
            .values(**columns)
        )
        return result

    monkeypatch.setattr(module, name, check_then_change)


_RESET = {"PasswordHash": "another-hash", "Password": None}


@pytest.mark.parametrize(
    "login, change, status_code",
    [
        ("password", _RESET, 401),
        ("password", {"Inactive": True}, 401),
        ("script", _RESET, 401),
        ("legacy", _RESET, 401),
        ("legacy", {"Inactive": True}, 401),
        ("change-password", _RESET, 401),
        # SSO doesn't use the password, so a reset doesn't concern it.
        ("sso", _RESET, 200),
        ("sso", {"Inactive": True}, 401),
    ],
)
def test_a_login_is_refused_when_the_account_changes_during_it(
    client_anonymous, session, alice, oidc_provider, monkeypatch, login, change, status_code
):
    if login == "legacy":
        creator = session.get(Creator, alice)
        creator.PasswordHash = None
        creator.Password = pbkdf2_hmac("sha256", b"alice-pw", b"6f4b661212", 10000)
        session.commit()
    headers = None
    if login == "change-password":
        headers = _bearer(_script_login(client_anonymous))
    _change_during_login(monkeypatch, session, login, **change)

    if login == "sso":
        oidc_provider.id_token_claims = oidc_provider.userinfo = {"sub": SUB}
        response = oidc_provider.login(client_anonymous)
    elif login == "change-password":
        response = _change_password(client_anonymous, headers)
    else:
        response = client_anonymous.post(
            "/auth/token" if login == "script" else "/auth/login",
            json={"username": "alice", "password": "alice-pw"},
        )

    assert response.status_code == status_code, response.text
    assert ("eyened_session" in response.cookies) == (status_code == 200)
