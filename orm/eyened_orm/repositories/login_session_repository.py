from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy import Row, delete, select
from sqlalchemy.orm import Session

from eyened_orm import Creator, LoginSession


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _utc_now() -> datetime:
    """Now as naive UTC, which is how the database returns stored times."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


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

    def get_valid(self, token: str) -> Row | None:
        """LoginSessionID, CreatorID and CreatorName, or None.

        None for an unknown token, a session past its end date and an inactive
        Account alike.
        """
        return self._session.execute(
            select(LoginSession.LoginSessionID, Creator.CreatorID, Creator.CreatorName)
            .join(Creator, Creator.CreatorID == LoginSession.CreatorID)
            .where(
                LoginSession.TokenHash == _hash_token(token),
                LoginSession.EndDate > _utc_now(),
                Creator.Inactive.is_(False),
            )
        ).one_or_none()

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
