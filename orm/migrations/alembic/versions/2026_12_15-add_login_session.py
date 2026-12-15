"""add LoginSession

Revision ID: a268455fecca
Revises: c7e1a4b90d22
Create Date: 2026-12-15 16:31:38.897263

Only adds a table; existing data does not change. Logging in needs this table,
so run the upgrade before starting the server.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a268455fecca"
down_revision: Union[str, None] = "c7e1a4b90d22"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "LoginSession",
        sa.Column("LoginSessionID", sa.Integer(), nullable=False),
        sa.Column("TokenHash", sa.String(length=64), nullable=False),
        sa.Column("CreatorID", sa.Integer(), nullable=False),
        sa.Column("Remember", sa.Boolean(), nullable=False),
        sa.Column("LastActivity", sa.DateTime(), nullable=False),
        sa.Column("EndDate", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["CreatorID"], ["Creator.CreatorID"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("LoginSessionID"),
        sa.UniqueConstraint("TokenHash"),
    )


def downgrade() -> None:
    op.drop_table("LoginSession")
