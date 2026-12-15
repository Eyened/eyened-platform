from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy import ColumnElement, Row, and_, case, delete, not_, select, update
from sqlalchemy.orm import Session

from eyened_orm import Creator, LoginSession


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _utc_now() -> datetime:
    """Now as naive UTC, which is how the database returns stored times."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _within_limits(idle: timedelta, short_idle: timedelta) -> ColumnElement[bool]:
    """The session is before its end date and was active recently enough."""
    now = _utc_now()
    return and_(
        LoginSession.EndDate > now,
        LoginSession.LastActivity
        > case((LoginSession.Remember, now - idle), else_=now - short_idle),
    )


_ACTIVITY_INTERVAL = timedelta(minutes=1)


class LoginSessionRepository:
    """Data access for LoginSession rows.

    Takes tokens and stores their hashes, so no token reaches the database.
    Takes no ``AccessScope``: it finds out who is asking, before a scope exists.
    """

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(
        self, token: str, *, creator_id: int, remember: bool, max_age: timedelta
    ) -> None:
        now = _utc_now()
        self._session.add(
            LoginSession(
                TokenHash=_hash_token(token),
                CreatorID=creator_id,
                Remember=remember,
                LastActivity=now,
                EndDate=now + max_age,
            )
        )
        self._session.flush()

    def get_valid(
        self, token: str, *, idle: timedelta, short_idle: timedelta
    ) -> Row | None:
        """LoginSessionID, LastActivity, CreatorID and CreatorName, or None.

        None for an unknown token, a session past its end date or its time
        without activity, and an inactive Account alike.
        """
        return self._session.execute(
            select(
                LoginSession.LoginSessionID,
                LoginSession.LastActivity,
                Creator.CreatorID,
                Creator.CreatorName,
            )
            .join(Creator, Creator.CreatorID == LoginSession.CreatorID)
            .where(
                LoginSession.TokenHash == _hash_token(token),
                _within_limits(idle, short_idle),
                Creator.Inactive.is_(False),
            )
        ).one_or_none()

    def save_activity(self, login: Row) -> bool:
        """Save that this session from ``get_valid`` is active, at most once a minute.

        True means the caller must commit now: the update locks the row, and
        other requests of the same session wait for it.
        """
        latest_to_replace = _utc_now() - _ACTIVITY_INTERVAL
        if login.LastActivity > latest_to_replace:
            return False
        # An update of the row, not of a loaded object: the session may have
        # ended since, or a parallel request may have saved already.
        self._session.execute(
            update(LoginSession)
            .where(
                LoginSession.LoginSessionID == login.LoginSessionID,
                LoginSession.LastActivity <= latest_to_replace,
            )
            .values(LastActivity=_utc_now())
        )
        return True

    def delete_expired(
        self, creator_id: int, *, idle: timedelta, short_idle: timedelta
    ) -> None:
        """Delete this Account's sessions that are past either limit."""
        # Look them up first, then delete by ID and in order, so that
        # simultaneous logins lock only these rows and cannot deadlock.
        expired = self._session.scalars(
            select(LoginSession.LoginSessionID)
            .where(
                LoginSession.CreatorID == creator_id,
                not_(_within_limits(idle, short_idle)),
            )
            .order_by(LoginSession.LoginSessionID)
        ).all()
        for session_id in expired:
            self._session.execute(
                delete(LoginSession).where(LoginSession.LoginSessionID == session_id)
            )

    def delete_by_token(self, token: str) -> None:
        """End the session of this token, if there is one."""
        # Deleting by a hash that isn't there would lock the gap around it and
        # block other logins, so look the row up first.
        session_id = self._session.scalar(
            select(LoginSession.LoginSessionID).where(
                LoginSession.TokenHash == _hash_token(token)
            )
        )
        if session_id is not None:
            self._session.execute(
                delete(LoginSession).where(LoginSession.LoginSessionID == session_id)
            )

    def delete_all(self) -> int:
        """End every session; return how many there were."""
        return self._session.execute(delete(LoginSession)).rowcount

    def delete_for_creator(self, creator_id: int, *, keep: int | None = None) -> None:
        """End every session of this Account, except the one with id ``keep``.

        Save the Account first: that waits for a login still in progress.
        """
        # One DELETE, with no lookup first: a plain SELECT could miss the session
        # of a login that committed after this transaction's first read.
        statement = delete(LoginSession).where(LoginSession.CreatorID == creator_id)
        if keep is not None:
            statement = statement.where(LoginSession.LoginSessionID != keep)
        self._session.execute(statement)
