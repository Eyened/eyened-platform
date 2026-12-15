"""The request's authenticated identity, resolved from its Login session.

Lives under ``server/services/`` rather than in ``server/routes/auth.py``
because ``server/services/access_scope.py`` needs ``CurrentUser`` and
``get_current_user``, and importing them from a route module closed a cycle:
``from ..routes.auth import ...`` first executes ``server/routes/__init__.py``,
whose first line is ``from . import segmentations``, which imports back into
``server.services``. The ``services -> routes`` edge is the defect; deleting it
is the fix, and a function-local import inside a factory would only hide it.

``server/routes/auth.py`` re-exports these names **by import**, so its existing
importers are unchanged and there is still exactly one function object per
name -- FastAPI's ``dependency_overrides`` keys on object identity, so a second
definition would make every test override silently miss.

Not a framework-neutral module: it is FastAPI-facing by design. It is kept
under ``server/services/`` so the two AST guards in
``test_no_session_in_service_or_route_signatures.py`` keep scanning it.
"""
from __future__ import annotations

from datetime import timedelta

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from eyened_orm.repositories.login_session_repository import LoginSessionRepository

from ..config import settings
from ..db import get_db


class CurrentUser:
    def __init__(self, creator_id: int, username: str, session_id: int | None = None):
        self.id = creator_id
        self.username = username
        # The Login session of this request.
        self.session_id = session_id


def get_cookie_token(request: Request) -> str | None:
    """The session token in this browser's cookie."""
    return request.cookies.get(settings.session_cookie_name)


def get_session_token(
    authorization: str = Header(None),
    cookie_token: str | None = Depends(get_cookie_token),
) -> str | None:
    """The request's session token: the Authorization header first, then the cookie."""
    if authorization and authorization.startswith("Bearer "):
        return authorization.removeprefix("Bearer ")
    return cookie_token


def get_current_user(
    token: str | None = Depends(get_session_token),
    session: Session = Depends(get_db),
) -> CurrentUser:
    """The active account whose Login session the request carries, or a 401."""
    if token:
        login_sessions = LoginSessionRepository(session)
        login = login_sessions.get_valid(
            token,
            idle=timedelta(days=settings.session_idle_days),
            short_idle=timedelta(minutes=settings.session_short_idle_minutes),
        )
        if login is not None:
            if login_sessions.save_activity(login):
                # Not at the end of the request: images load in parallel and
                # would wait for each other, and a failed request counts too.
                session.commit()
            return CurrentUser(
                creator_id=login.CreatorID,
                username=login.CreatorName,
                session_id=login.LoginSessionID,
            )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
    )
