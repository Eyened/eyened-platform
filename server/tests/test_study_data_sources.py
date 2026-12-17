"""Study extensions: protocol callbacks after the study is in scope."""
from __future__ import annotations

import asyncio
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

import pytest

import server.services.study_service as study_service
import server.study_extension as study_extension
from eyened_orm.utils.factories import make_patient, make_project, make_study, scope_for
from server.study_extension import (
    Contribution,
    ExtensionContext,
    HtmlContribution,
    TablesContribution,
)

BODY = TablesContribution(groups={"table": [["a", 1]]})


@dataclass
class Registry:
    name: str = "Registry"
    projects: tuple[str, ...] = ("Alpha",)
    result: Contribution | None = field(default_factory=lambda: BODY)
    error: BaseException | None = None
    sleep_s: float = 0
    on_fetch: Callable[[], None] | None = None
    fetch_calls: int = 0
    last_ctx: ExtensionContext | None = None

    def applies(self, ctx: ExtensionContext) -> bool:
        return ctx.project_name in self.projects

    def fetch(self, ctx: ExtensionContext) -> TablesContribution | None:
        self.fetch_calls += 1
        self.last_ctx = ctx
        if self.sleep_s:
            time.sleep(self.sleep_s)
        if self.on_fetch is not None:
            self.on_fetch()
        if self.error is not None:
            raise self.error
        return self.result


@pytest.fixture()
def registry() -> Registry:
    return Registry()


@pytest.fixture()
def sources(registry: Registry, monkeypatch):
    monkeypatch.setattr(study_extension, "get_extensions", lambda: (registry,))


@pytest.fixture()
def studies(session):
    made = {}
    for name, identifier in (("Alpha", "a/b c"), ("Other", "p2")):
        project = make_project(session, name)
        patient = make_patient(session, project, identifier)
        study = make_study(session, patient, date(2020, 1, 2))
        made[name] = {"project": project.ProjectID, "study": study.StudyID}
    session.commit()
    return made


def _search(client, identifier: str):
    response = client.post(
        "/studies/search",
        json={
            "conditions": [
                {
                    "variable": "Patient Identifier",
                    "operator": "==",
                    "value": identifier,
                }
            ],
            "order_by": "Study Date",
            "order": "ASC",
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["studies"]


def test_a_matching_study_lists_and_fetches(client, sources, registry, studies):
    study_id = studies["Alpha"]["study"]

    listed = _search(client, "a/b c")
    fetched = client.get(f"/studies/{study_id}/data-sources/Registry")
    # Names ride on the study. There is no collection route.
    assert client.get(f"/studies/{study_id}/data-sources").status_code == 404

    assert listed[0]["data_sources"] == [{"name": "Registry"}]
    assert fetched.status_code == 200
    assert fetched.json() == {"kind": "tables", "groups": {"table": [["a", 1]]}}
    assert registry.fetch_calls == 1
    assert registry.last_ctx is not None
    assert registry.last_ctx.patient_identifier == "a/b c"
    assert registry.last_ctx.project_name == "Alpha"
    assert registry.last_ctx.study_date == date(2020, 1, 2)
    assert not hasattr(registry.last_ctx, "session")


def test_a_non_matching_project_gets_no_source(client, sources, registry, studies):
    study_id = studies["Other"]["study"]

    assert _search(client, "p2")[0]["data_sources"] == []
    assert client.get(f"/studies/{study_id}/data-sources/Registry").status_code == 404
    assert registry.fetch_calls == 0


def test_no_extensions_skip_context_creation(client, monkeypatch, studies):
    monkeypatch.setattr(study_extension, "get_extensions", lambda: ())

    def fail(*args, **kwargs):
        raise AssertionError("context should not be built")

    monkeypatch.setattr(study_service, "extension_context", fail)

    assert _search(client, "a/b c")[0]["data_sources"] == []


def test_an_invisible_study_is_404_and_never_calls_the_extension(
    client_scoped, sources, registry, studies
):
    client, set_scope = client_scoped
    set_scope(scope_for(studies["Other"]["project"]))
    study_id = studies["Alpha"]["study"]

    found = client.post(
        "/studies/search",
        json={
            "conditions": [],
            "order_by": "Study Date",
            "order": "ASC",
        },
    )
    assert found.status_code == 200, found.text
    assert study_id not in found.json()["result_ids"]
    assert client.get(f"/studies/{study_id}/data-sources/Registry").status_code == 404
    assert registry.fetch_calls == 0


def test_a_project_member_can_fetch(client_scoped, sources, studies):
    client, set_scope = client_scoped
    set_scope(scope_for(studies["Alpha"]["project"]))

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 200
    assert response.json()["kind"] == "tables"


def test_an_unknown_source_is_404(client, sources, registry, studies):
    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Nope")

    assert response.status_code == 404
    assert registry.fetch_calls == 0


def test_fetch_none_is_404(client, sources, registry, studies):
    registry.result = None

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 404
    assert "a/b c" not in response.text


def test_a_raised_fetch_is_502(client, sources, registry, studies):
    registry.error = RuntimeError("boom")

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 502
    assert "a/b c" not in response.text


def test_an_html_contribution_is_returned(client, sources, registry, studies):
    registry.result = HtmlContribution(html="<p>Hello</p>")

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 200
    assert response.json() == {"kind": "html", "html": "<p>Hello</p>"}


def test_invalid_envelope_is_502(client, sources, registry, studies):
    registry.result = {"kind": "nope"}  # type: ignore[assignment]

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 502
    assert "a/b c" not in response.text


def test_a_slow_fetch_is_502(client, sources, registry, studies, monkeypatch):
    monkeypatch.setattr(study_service, "FETCH_TIMEOUT", 0.05)
    registry.sleep_s = 0.4

    started = time.perf_counter()
    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")
    elapsed = time.perf_counter() - started

    assert response.status_code == 502
    assert elapsed < 0.25
    assert "a/b c" not in response.text


def test_the_transaction_has_ended_before_the_source_is_called(
    client, session, sources, registry, studies
):
    seen: list[bool] = []
    registry.on_fetch = lambda: seen.append(session.in_transaction())

    response = client.get(f"/studies/{studies['Alpha']['study']}/data-sources/Registry")

    assert response.status_code == 200
    assert seen == [False]


def _context() -> ExtensionContext:
    return ExtensionContext(
        study_id=1,
        study_date=date(2020, 1, 2),
        study_round=None,
        study_description=None,
        patient_id=1,
        patient_identifier="a/b c",
        patient_birth_date=None,
        patient_sex=None,
        project_id=1,
        project_name="Alpha",
        actor_id=1,
        actor_username="tester",
    )


def test_concurrent_fetches_start_without_a_limit():
    all_started = threading.Barrier(6)

    class Slow:
        name = "Slow"

        def fetch(self, ctx: ExtensionContext) -> TablesContribution:
            all_started.wait(timeout=1)
            return BODY

    async def six() -> list[Contribution]:
        return await asyncio.gather(
            *(study_service.fetch_data_source(Slow(), _context()) for _ in range(6))
        )

    assert asyncio.run(six()) == [BODY] * 6


def test_fetch_does_not_block_the_event_loop():
    started = threading.Event()
    release = threading.Event()

    class Hold:
        name = "Hold"

        def fetch(self, ctx: ExtensionContext) -> TablesContribution:
            started.set()
            release.wait(timeout=1)
            return BODY

    async def check() -> float:
        before = time.perf_counter()
        pending = asyncio.create_task(
            study_service.fetch_data_source(Hold(), _context())
        )
        while not started.is_set():
            await asyncio.sleep(0)
        elapsed = time.perf_counter() - before
        release.set()
        assert await pending == BODY
        return elapsed

    assert asyncio.run(check()) < 0.25


def test_one_broken_applies_still_lists_the_other(client, monkeypatch, studies, caplog):
    @dataclass
    class Boom:
        name: str = "Boom"

        def applies(self, ctx: ExtensionContext) -> bool:
            raise RuntimeError(ctx.patient_identifier)

        def fetch(self, ctx: ExtensionContext) -> TablesContribution | None:
            return None

    good = Registry()
    monkeypatch.setattr(study_extension, "get_extensions", lambda: (Boom(), good))

    with caplog.at_level("WARNING"):
        listed = _search(client, "a/b c")

    assert listed[0]["data_sources"] == [{"name": "Registry"}]
    assert "Boom" in caplog.text
    assert "RuntimeError" in caplog.text
    assert "a/b c" not in caplog.text
