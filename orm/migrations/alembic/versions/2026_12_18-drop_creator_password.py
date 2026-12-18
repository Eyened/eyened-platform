"""drop Creator.Password

Revision ID: 74d6e90f127a
Revises: a268455fecca
Create Date: 2026-12-18 12:00:00.000000

Drops the old password column. Passwords live in PasswordHash only. An account
with no PasswordHash has no password after this; an administrator sets one on
the admin page. The downgrade adds the column back empty.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "74d6e90f127a"
down_revision: Union[str, None] = "a268455fecca"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("Creator", "Password")


def downgrade() -> None:
    op.add_column(
        "Creator", sa.Column("Password", sa.BINARY(length=32), nullable=True)
    )
