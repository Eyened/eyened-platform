from collections.abc import Callable

from fastapi import APIRouter, Depends, Response
from fastapi.concurrency import run_in_threadpool

from ..db import get_transaction_end
from ..dtos.dto_converter import DTOConverter
from ..dtos.dtos_aux import ObjectTagPATCH, ObjectTagPOST, TagMeta
from ..study_extension import Contribution
from ..services.study_service import (
    StudyService,
    fetch_data_source,
    get_study_service,
)
from .auth import CurrentUser, get_current_user

router = APIRouter()


@router.post("/studies/{study_id}/tags", response_model=TagMeta)
def tag_study(
    study_id: int,
    body: ObjectTagPOST,
    service: StudyService = Depends(get_study_service),
    current_user: CurrentUser = Depends(get_current_user),
) -> TagMeta:
    """Attach a Tag to a Study by tag ID (idempotent)."""
    link = service.tag_study(
        study_id,
        body.tag_id,
        body.comment,
    )
    return DTOConverter.link_to_tag_metadata(link)


@router.delete("/studies/{study_id}/tags/{tag_id}", status_code=204)
def untag_study(
    study_id: int,
    tag_id: int,
    service: StudyService = Depends(get_study_service),
    current_user: CurrentUser = Depends(get_current_user),
):
    """Remove a Tag from a Study (idempotent)."""
    service.untag_study(
        study_id,
        tag_id,
    )
    return Response(status_code=204)


@router.patch("/studies/{study_id}/tags/{tag_id}", response_model=TagMeta)
def patch_study_tag(
    study_id: int,
    tag_id: int,
    body: ObjectTagPATCH,
    service: StudyService = Depends(get_study_service),
    current_user: CurrentUser = Depends(get_current_user),
) -> TagMeta:
    """Update comment on an existing Study tag link."""
    link = service.patch_study_tag(
        study_id,
        tag_id,
        body.comment,
    )
    return DTOConverter.link_to_tag_metadata(link)


@router.get(
    "/studies/{study_id}/data-sources/{name}",
    response_model=Contribution,
)
async def get_study_data_source(
    study_id: int,
    name: str,
    service: StudyService = Depends(get_study_service),
    end_transaction: Callable[[], None] = Depends(get_transaction_end),
    current_user: CurrentUser = Depends(get_current_user),
) -> Contribution:
    """This study's contribution from a named extension.

    Async so that waiting for the source holds no request thread. The lookup
    ends the transaction first, so the wait holds no database connection.
    """

    def resolve():
        found = service.resolve_data_source(study_id, name)
        end_transaction()
        return found

    extension, ctx = await run_in_threadpool(resolve)
    return await fetch_data_source(extension, ctx)
