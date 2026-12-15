from datetime import timedelta
from hashlib import pbkdf2_hmac
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from eyened_orm import AuditLog, Creator, CreatorTagLink
from eyened_orm.repositories.login_session_repository import LoginSessionRepository
from eyened_orm.tag import TagType
from eyened_orm.utils.db_users import hash_password
from eyened_orm.utils.factories import make_tag

from server.config import settings
from server.routes.auth import generate_secure_token, validate_secure_token


def test_generate_verify_secure_token():
    """Test that we can generate and validate a token"""
    secret_key = "some-secret-key"
    token, token_hash = generate_secure_token(secret_key)
    assert token is not None
    assert token_hash is not None
    assert token != token_hash

    assert validate_secure_token(token, token_hash, secret_key)


def _legacy_hash(password: str) -> bytes:
    """Reproduce AuthService.authenticate's legacy pbkdf2 hash for seeding a pre-migration Creator."""
    return pbkdf2_hmac("sha256", password.encode(), "6f4b661212".encode(), 10000)


def test_login_with_legacy_password_migrates_hash_and_audits_once(
    client, session
):
    """Legacy-hash login migrates PasswordHash/clears Password and records exactly
    one AuditLog UPDATE row for Creator -- committed only at the request boundary
    (get_db), not mid-handler inside AuthService.authenticate."""
    creator = Creator(
        CreatorName="legacy-user",
        Password=_legacy_hash("old-password"),
        PasswordHash=None,
        IsHuman=True,
    )
    session.add(creator)
    session.commit()
    creator_id = creator.CreatorID
    LoginSessionRepository(session).add(
        "earlier-login",
        creator_id=creator_id,
        remember=True,
        max_age=timedelta(days=30),
    )
    session.commit()

    original_commit = session.commit
    commit_calls = []

    def _tracking_commit():
        commit_calls.append(1)
        return original_commit()

    session.commit = _tracking_commit

    response = client.post(
        "/auth/login",
        json={"username": "legacy-user", "password": "old-password"},
    )

    assert response.status_code == 200, response.text

    migrated = session.get(Creator, creator_id)
    assert migrated.Password is None
    assert migrated.PasswordHash is not None

    audit_rows = (
        session.query(AuditLog)
        .filter_by(Entity="Creator", EntityID=str(creator_id))
        .all()
    )
    assert len(audit_rows) == 1
    assert audit_rows[0].Action == "UPDATE"
    assert audit_rows[0].Changes == {"password_hash": "migrated from legacy"}

    # Exactly one commit -- get_db's request-boundary commit. A second commit here
    # would mean AuthService.authenticate is still committing mid-handler.
    assert commit_calls == [1]

    # The password is the same, so the account's other logins go on.
    assert LoginSessionRepository(session).get_valid("earlier-login") is not None


def test_change_password_persists_new_password_and_invalidates_old(
    client, session
):
    """POST /auth/change-password persists the new password to the request
    boundary (not mid-handler): a follow-up /auth/login succeeds with the new
    password and fails (401) with the old one."""
    creator = Creator(
        # Must match the `client` fixture's overridden CurrentUser (username="tester"):
        # change_password looks the acting user up by current_user.username.
        CreatorName="tester",
        PasswordHash=hash_password("old-password"),
        IsHuman=True,
    )
    session.add(creator)
    session.commit()

    response = client.post(
        "/auth/change-password",
        json={"old_password": "old-password", "new_password": "correct horse battery staple"},
    )
    assert response.status_code == 200, response.text

    old_login = client.post(
        "/auth/login", json={"username": "tester", "password": "old-password"}
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/auth/login", json={"username": "tester", "password": "correct horse battery staple"}
    )
    assert new_login.status_code == 200


def test_check_oidc_login_creates_new_account_but_does_not_commit(session, monkeypatch):
    """check_oidc_login creates a new Creator for an unknown OIDC subject but
    only flushes -- a rollback (get_db's, on a later exception) discards the
    new account entirely, since neither it nor create_user commits."""
    import server.routes.auth as auth_module
    from server.routes.auth import check_oidc_login

    monkeypatch.setattr(
        auth_module,
        "settings",
        SimpleNamespace(oidc=SimpleNamespace(create_new_accounts=True)),
    )

    claims = {"sub": "abc123", "email": "new.oidc.user@example.org"}
    creator = check_oidc_login(claims, session)

    assert creator.CreatorName == "new.oidc.user@example.org"
    assert creator.EmployeeIdentifier == "oidc:sub:abc123"

    session.rollback()  # get_db does this in production on a later exception
    assert session.query(Creator).filter_by(CreatorName="new.oidc.user@example.org").count() == 0


def test_check_oidc_login_migrates_non_subject_identifier_but_does_not_commit(session):
    """check_oidc_login replaces a non-Subject OIDC identifier with the
    Subject-claim identifier, but only flushes -- same request-boundary-owns-
    the-commit property as new-account creation above."""
    from server.routes.auth import check_oidc_login

    creator = Creator(
        CreatorName="legacy-oidc-user",
        EmployeeIdentifier="oidc:email:old@example.com",
        IsHuman=True,
    )
    session.add(creator)
    session.commit()
    creator_id = creator.CreatorID

    claims = {"sub": "sub-999", "email": "old@example.com"}
    found = check_oidc_login(claims, session)

    assert found.CreatorID == creator_id
    assert found.EmployeeIdentifier == "oidc:sub:sub-999"

    session.rollback()  # get_db does this in production on a later exception
    reloaded = session.get(Creator, creator_id)
    assert reloaded.EmployeeIdentifier == "oidc:email:old@example.com"


def test_a_request_without_a_login_is_refused_whatever_the_environment_says(
    client_anonymous, monkeypatch
):
    """EYENED_API_PUBLIC_AUTH_DISABLED is not a setting, so setting it does nothing."""
    from server.config import Settings

    monkeypatch.setenv("EYENED_API_PUBLIC_AUTH_DISABLED", "true")
    # Settings are read once at import, so read them again with the variable set.
    monkeypatch.setattr("server.services.current_user.settings", Settings())

    assert client_anonymous.get("/auth/me").status_code == 401


def _seed_deactivatable_account(session):
    """A creator with a real password, a project membership, and a patient in it.

    The membership is load-bearing: without it the active control's
    ``GET /patients/{id}`` would 404 for want of reach, and the deactivated
    401 would then be indistinguishable from "this account never had access".
    """
    from eyened_orm.authz.roles import ProjectRole
    from eyened_orm.repositories.project_member_repository import (
        ProjectMemberRepository,
    )
    from eyened_orm.utils.factories import make_patient, make_project

    creator = Creator(
        CreatorName="revoked",
        PasswordHash=hash_password("pw0"),
        IsHuman=True,
        Inactive=False,
    )
    session.add(creator)
    session.flush()
    project = make_project(session, "revoked-P")
    patient = make_patient(session, project, "revoked-pat")
    ProjectMemberRepository(session).upsert(
        creator.CreatorID, project.ProjectID, ProjectRole.grader
    )
    creator_id = creator.CreatorID
    patient_id = patient.PatientID
    session.commit()
    return creator_id, patient_id


def test_a_deactivated_account_cannot_authenticate(
    client_anonymous, session
):
    """v0.3: "A deactivated user cannot authenticate and holds no access."

    The same probe, run twice against the same account -- once
    active, once deactivated -- through the real ``get_current_user`` and
    ``get_access_scope`` (this is why the fixture is ``client_anonymous``: the
    ``client`` fixture overrides both and the probe would prove nothing).

    The active half is not decoration. Every 401 below must mean "deactivated";
    with no positive control a route that is simply broken, or a password that
    never verified, produces exactly the same 401s.
    """
    creator_id, patient_id = _seed_deactivatable_account(session)
    bearer = _bearer(client_anonymous, "revoked")

    # --- active: the probe's positive control -------------------------------
    assert client_anonymous.get(f"/patients/{patient_id}", headers=bearer).status_code == 200
    assert client_anonymous.post(
        "/auth/login", json={"username": "revoked", "password": "pw0"}
    ).status_code == 200
    assert client_anonymous.post(
        "/auth/token", json={"username": "revoked", "password": "pw0"}
    ).status_code == 200
    assert client_anonymous.get("/auth/me", headers=bearer).status_code == 200
    assert client_anonymous.post(
        "/auth/change-password",
        json={"old_password": "pw0", "new_password": "correct horse battery staple"},
        headers=bearer,
    ).status_code == 200

    session.get(Creator, creator_id).Inactive = True
    session.commit()

    # --- deactivated --------------------------------------------------------
    assert client_anonymous.get(f"/patients/{patient_id}", headers=bearer).status_code == 401
    assert client_anonymous.post(
        "/auth/login", json={"username": "revoked", "password": "correct horse battery staple"}
    ).status_code == 401
    assert client_anonymous.post(
        "/auth/token", json={"username": "revoked", "password": "correct horse battery staple"}
    ).status_code == 401
    assert client_anonymous.get("/auth/me", headers=bearer).status_code == 401
    assert client_anonymous.post(
        "/auth/change-password",
        json={"old_password": "correct horse battery staple", "new_password": "pw2"},
        headers=bearer,
    ).status_code == 401

    # The refusal must not have been a silent success: the password the
    # deactivated call tried to set must not be the one on the row.
    from eyened_orm.utils.db_users import verify_password

    assert verify_password("correct horse battery staple", session.get(Creator, creator_id).PasswordHash)


def test_registering_a_taken_username_is_a_409_not_a_500(client, session):
    """``AuthService.register`` checks ``CreatorRepository.get_by_name`` for a
    taken name and raises ``ConflictError`` directly, rather than letting the
    insert fail; uncaught, a taken name would reach ``main.py``'s blanket
    handler as a 500. An unauthenticated caller could then tell 200 (name free)
    from 500 (name taken) and enumerate every account name on the platform.

    A 409 does not remove the distinction -- a registration endpoint cannot
    hide a collision and still refuse the write -- and the endpoint staying
    unauthenticated is separately an accepted risk. What it removes is the
    server error: the collision is now an answer the route gives on purpose.
    ``check_oidc_login`` answers its own auto-provision collision the same way,
    but by a different path -- it catches ``create_user``'s ``ValueError`` in
    ``routes/auth.py``, where this raises ``ConflictError`` from the service.

    The free-name control is what makes the 409 mean "taken" rather than
    "registration is broken".
    """
    first = client.post(
        "/auth/register", json={"username": "newcomer", "password": "correct horse battery staple"}
    )
    assert first.status_code == 200, first.text

    again = client.post(
        "/auth/register", json={"username": "newcomer", "password": "other"}
    )
    assert again.status_code == 409, again.text
    assert again.json() == {"detail": "An account with this username already exists."}

    # The refusal must not have created a second row under the same name.
    assert session.query(Creator).filter_by(CreatorName="newcomer").count() == 1


def _seed_user(session, name, *, password="pw0", is_admin=False):
    """A password account, committed; its id is read before the commit expires it."""
    creator = Creator(
        CreatorName=name,
        PasswordHash=hash_password(password),
        IsHuman=True,
        IsAdmin=is_admin,
    )
    session.add(creator)
    session.flush()
    creator_id = creator.CreatorID
    session.commit()
    return creator_id


def _bearer(client, username, password="pw0"):
    """Log in as a script does; return the Authorization header with the token."""
    response = client.post(
        "/auth/token", json={"username": username, "password": password}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_me_reports_is_admin_for_an_administrator_and_for_everyone_else(
    client_anonymous, session
):
    """/auth/me's is_admin is true for an administrator and false for a non-administrator."""
    _seed_user(session, "an-admin", is_admin=True)
    _seed_user(session, "a-member")

    as_admin = client_anonymous.get("/auth/me", headers=_bearer(client_anonymous, "an-admin"))
    as_member = client_anonymous.get("/auth/me", headers=_bearer(client_anonymous, "a-member"))

    assert as_admin.status_code == 200, as_admin.text
    assert as_member.status_code == 200, as_member.text
    # control: both directions at once, so a hard-coded value fails one of them
    assert (as_admin.json()["is_admin"], as_member.json()["is_admin"]) == (True, False)


def _audit_ids(session):
    """Every AuditLog id present now, to diff against after the act."""
    return set(session.scalars(select(AuditLog.AuditLogID)))


def _new_audit_rows(session, before):
    """AuditLog rows written since ``before`` was taken, oldest first."""
    return [
        row
        for row in session.scalars(select(AuditLog).order_by(AuditLog.AuditLogID))
        if row.AuditLogID not in before
    ]


def test_me_returns_the_callers_starred_tags_and_no_one_elses(
    client_anonymous, session
):
    """/auth/me's starred_tags are exactly the caller's stars."""
    alice_id = _seed_user(session, "alice")
    bob_id = _seed_user(session, "bob")
    alice = session.get(Creator, alice_id)
    tag_ids = [
        make_tag(session, name, TagType.Study, alice).TagID for name in ("t1", "t2", "t3")
    ]
    session.add_all(
        [
            CreatorTagLink(CreatorID=alice_id, TagID=tag_ids[0]),
            CreatorTagLink(CreatorID=alice_id, TagID=tag_ids[2]),
            # control: another user's star, which a read missing its filter would return
            CreatorTagLink(CreatorID=bob_id, TagID=tag_ids[1]),
        ]
    )
    session.commit()

    response = client_anonymous.get("/auth/me", headers=_bearer(client_anonymous, "alice"))

    assert response.status_code == 200, response.text
    assert sorted(response.json()["starred_tags"]) == sorted([tag_ids[0], tag_ids[2]])


def test_unknown_deactivated_and_wrong_password_logins_get_one_answer(
    client_anonymous, session
):
    """An unknown user, a deactivated account and a wrong password are indistinguishable 401s."""
    _seed_user(session, "active")
    revoked_id = _seed_user(session, "revoked")
    session.get(Creator, revoked_id).Inactive = True
    session.commit()

    def login(username, password):
        response = client_anonymous.post(
            "/auth/login", json={"username": username, "password": password}
        )
        return response.status_code, response.json()

    # control: the right password succeeds, so a 401 below is a refusal, not a broken login
    assert login("active", "pw0")[0] == 200
    refused = (401, {"detail": "Invalid credentials"})
    assert login("nobody", "pw0") == refused
    assert login("revoked", "pw0") == refused
    assert login("active", "wrong") == refused


def test_token_returns_the_user_and_a_token_that_logs_them_in(
    client_anonymous, session
):
    """/auth/token returns the authenticated user and a token for their session."""
    creator_id = _seed_user(session, "token-user")

    response = client_anonymous.post(
        "/auth/token", json={"username": "token-user", "password": "pw0"}
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["user"]["id"], body["user"]["username"]) == (creator_id, "token-user")
    assert set(body) == {"access_token", "token_type", "expires_in", "user"}
    assert body["token_type"] == "bearer"
    me = client_anonymous.get(
        "/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
    )
    assert me.json()["id"] == creator_id


def test_change_password_writes_one_audit_row_attributed_to_the_caller(
    client_anonymous, session
):
    """A password change adds exactly one Creator UPDATE row naming the caller as actor."""
    creator_id = _seed_user(session, "changer", password="old")
    bearer = _bearer(client_anonymous, "changer", password="old")
    before = _audit_ids(session)

    response = client_anonymous.post(
        "/auth/change-password",
        json={"old_password": "old", "new_password": "correct horse battery staple"},
        headers=bearer,
    )

    assert response.status_code == 200, response.text
    # control: only rows written by the act are counted, so a pre-existing row cannot satisfy this
    [row] = _new_audit_rows(session, before)
    assert (row.Action, row.Entity, row.EntityID) == ("UPDATE", "Creator", str(creator_id))
    assert (row.ActorID, row.TrustedPath) == (creator_id, None)
    assert row.Changes == {"password_hash": "updated"}


def test_register_refuses_a_weak_password(client_anonymous, session):
    """400 with a stable code and the failed rule, and no account."""
    response = client_anonymous.post(
        "/auth/register", json={"username": "newcomer", "password": "short"}
    )

    assert response.status_code == 400, response.text
    assert response.json() == {
        "detail": {
            "code": "weak_password",
            "message": "password must be at least 15 characters",
        }
    }
    assert session.query(Creator).filter_by(CreatorName="newcomer").count() == 0


def test_change_password_refuses_a_weak_password(
    client_anonymous, session
):
    _seed_user(session, "changer")

    response = client_anonymous.post(
        "/auth/change-password",
        json={"old_password": "pw0", "new_password": "short"},
        headers=_bearer(client_anonymous, "changer"),
    )

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "weak_password"


def test_register_writes_one_audit_row_on_the_auth_register_trusted_path(
    client_anonymous, session
):
    """Registration adds exactly one Creator INSERT row attributed to TrustedPath auth:register."""
    before = _audit_ids(session)

    response = client_anonymous.post(
        "/auth/register", json={"username": "newcomer", "password": "correct horse battery staple"}
    )

    assert response.status_code == 200, response.text
    # control: only rows written by the act are counted, so a pre-existing row cannot satisfy this
    [row] = _new_audit_rows(session, before)
    assert (row.Action, row.Entity, row.EntityID) == (
        "INSERT",
        "Creator",
        str(response.json()["id"]),
    )
    assert (row.ActorID, row.TrustedPath) == (None, "auth:register")
    assert row.Changes == {"username": "newcomer", "is_human": True}


def test_registering_then_authenticating_with_the_same_password_succeeds(
    client_anonymous
):
    """A password set by /auth/register authenticates through /auth/token."""
    register = client_anonymous.post(
        "/auth/register", json={"username": "fresh-account", "password": "correct horse battery staple"}
    )
    assert register.status_code == 200, register.text

    right = client_anonymous.post(
        "/auth/token", json={"username": "fresh-account", "password": "correct horse battery staple"}
    )
    assert right.status_code == 200, right.text

    # control: a wrong password must still be refused, so a register that
    # stores an unusable hash -- or a verify that accepts anything -- cannot
    # satisfy the assertion above
    wrong = client_anonymous.post(
        "/auth/token", json={"username": "fresh-account", "password": "not-pw0"}
    )
    assert wrong.status_code == 401, wrong.text


@pytest.mark.parametrize("route", ["/auth/login", "/auth/token"])
@pytest.mark.parametrize(
    "password_enabled, expected_status", [(False, 403), (True, 200)], ids=["off", "on"]
)
def test_password_login_follows_the_password_enabled_setting(
    client_anonymous, session, monkeypatch, route, password_enabled, expected_status
):
    """With password login off, correct credentials are refused; on, they log in."""
    import server.routes.auth as auth_routes

    monkeypatch.setattr(
        auth_routes,
        "settings",
        settings.model_copy(update={"auth_password_enabled": password_enabled}),
    )
    _seed_user(session, "gated-user")

    response = client_anonymous.post(
        route, json={"username": "gated-user", "password": "pw0"}
    )

    assert response.status_code == expected_status, response.text
    if not password_enabled:
        assert response.json() == {"detail": "Password login is disabled."}
        assert "set-cookie" not in response.headers


@pytest.mark.parametrize(
    "password_enabled, expected_status", [(False, 403), (True, 200)], ids=["off", "on"]
)
def test_sign_up_follows_the_password_enabled_setting(
    client_anonymous, session, monkeypatch, password_enabled, expected_status
):
    """With password login off, sign-up is refused and creates no account; on, it signs up."""
    import server.routes.auth as auth_routes

    monkeypatch.setattr(
        auth_routes,
        "settings",
        settings.model_copy(update={"auth_password_enabled": password_enabled}),
    )

    response = client_anonymous.post(
        "/auth/register",
        json={"username": "gated-newcomer", "password": "correct horse battery staple"},
    )

    assert response.status_code == expected_status, response.text
    if not password_enabled:
        assert response.json() == {"detail": "Password login is disabled."}
        assert session.scalar(
            select(Creator).where(Creator.CreatorName == "gated-newcomer")
        ) is None
