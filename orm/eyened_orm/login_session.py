from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base

__all__ = ["LoginSession"]


class LoginSession(Base):
    """One login of an Account, in a browser or a script.

    The holder has a random token; the row has only the token's hash. Deleting
    the row ends the login. Times are UTC and set by the application.
    """

    __tablename__ = "LoginSession"

    LoginSessionID: Mapped[int] = mapped_column(primary_key=True)
    # SHA-256 of the token, in hex.
    TokenHash: Mapped[str] = mapped_column(
        String(64), unique=True, info={"private": True}
    )
    CreatorID: Mapped[int] = mapped_column(
        ForeignKey("Creator.CreatorID", ondelete="CASCADE")
    )
    # "Keep me logged in" was ticked.
    Remember: Mapped[bool] = mapped_column(Boolean)
    LastActivity: Mapped[datetime]
    # Fixed at login; activity never moves it.
    EndDate: Mapped[datetime]
