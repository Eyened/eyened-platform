"""
Pydantic DTOs for EyeNed Platform
Auto-generated from TypeScript datamodel mappings

This file contains DTOs that represent:
1. Database field representations (with string field names as they appear in DB)
2. Frontend object representations (with property names as used in TypeScript)
"""

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from eyened_orm.image_instance import ETDRSField, Laterality, Modality, ModalityType
from eyened_orm.patient import SexEnum as Sex
from pydantic import BaseModel, Field, field_serializer

from .dtos_aux import DataSourceGET, TagMeta
from .dtos_main import FormAnnotationGET, ModelMeta, ModelSegmentationGET, SegmentationGET

# Type aliases matching TypeScript types
AnatomicRegion = str  # Based on database field


# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
# ========================= PROJECT, PATIENT, STUDY, SERIES =========================
# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
class ProjectGET(BaseModel):
    id: int
    name: str
    external: bool
    description: Optional[str] = None


class RegistrationSet(BaseModel):
    """Pairwise registration edge between two images (PublicID keys)."""

    image1: str = Field(description="Public image ID of the source image")
    image2: str = Field(description="Public image ID of the target image")
    transform: Dict[str, Any] = Field(description="rtnls_registration transform JSON")


class PatientAttributeValueGET(BaseModel):
    """One attribute value produced by a model (or manual entry when model is null)."""

    value: Any
    model: Optional[ModelMeta] = None


class PatientDetailGET(BaseModel):
    id: int
    identifier: str
    birth_date: Optional[date] = None
    sex: Optional[Sex] = None
    project: "ProjectMeta"
    attrs: Dict[str, List[PatientAttributeValueGET]] = Field(default_factory=dict)

    @field_serializer("birth_date")
    def serialize_birth_date(self, value: Optional[date]) -> Optional[str]:
        """Serialize date as YYYY-MM-DD string."""
        return value.isoformat() if value is not None else None


class StudyGET(BaseModel):
    id: int
    description: Optional[str] = None
    date: date
    round: Optional[int] = None
    age: Optional[float] = None  # patient age in years
    project: "ProjectMeta"
    patient: "PatientMeta"
    series: Optional[List["SeriesGET"]] = None
    tags: List[TagMeta]
    data_sources: List[DataSourceGET] = Field(default_factory=list)

    @field_serializer('date')
    def serialize_date(self, value: date) -> str:
        """Serialize date as YYYY-MM-DD string."""
        return value.isoformat()


class SeriesGET(BaseModel):
    id: int
    laterality: Optional[Laterality] = None
    series_number: Optional[int] = None
    series_instance_uid: str
    instance_ids: List[str] = Field(default_factory=list)


# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
# ========================= INSTANCE METADATA =========================
# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
class ProjectMeta(BaseModel):
    id: int
    name: str


class PatientMeta(BaseModel):
    id: int
    identifier: str
    birth_date: Optional[date] = None
    sex: Optional[Sex] = None

    @field_serializer('birth_date')
    def serialize_birth_date(self, value: Optional[date]) -> Optional[str]:
        """Serialize date as YYYY-MM-DD string."""
        return value.isoformat() if value is not None else None


class StudyMeta(BaseModel):
    id: int
    date: date

    @field_serializer('date')
    def serialize_date(self, value: date) -> str:
        """Serialize date as YYYY-MM-DD string."""
        return value.isoformat()


class SeriesMeta(BaseModel):
    id: int


class DeviceMeta(BaseModel):
    manufacturer: str
    model: str


class ScanMeta(BaseModel):
    mode: str


# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
# ========================= IMAGES ============================
# +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++


class ImageStorageGET(BaseModel):
    """One on-disk (or object-store) file belonging to an ImageInstance."""

    id: int
    format: str
    is_primary: bool
    role: Optional[str] = Field(
        None, description="Channel of this file, such as angio_flow"
    )
    sop_instance_uid: Optional[str] = None


class ImageBase(BaseModel):
    """Image metadata exposed via public id."""

    sop_instance_uid: str
    data_format: str
    data_source_id: Optional[str] = None
    modality: Optional[Modality] = None
    dicom_modality: Optional[ModalityType] = None
    etdrs_field: Optional[ETDRSField] = None
    angio_graphy: str
    laterality: Optional[Laterality] = None
    anatomic_region: AnatomicRegion
    rows: int
    columns: int
    nr_of_frames: int
    resolution_horizontal: float
    resolution_vertical: float
    resolution_axial: float
    cf_roi: Optional[Dict[str, Any]] = None
    cf_keypoints: Optional[Dict[str, Any]] = None
    cf_quality: Optional[float] = None
    date_inserted: datetime
    date_modified: Optional[datetime] = None
    date_preprocessed: Optional[datetime] = None
    storages: List[ImageStorageGET]


class ImageGET(ImageBase):
    id: str
    project: ProjectMeta
    patient: PatientMeta
    study: StudyMeta
    series: SeriesMeta
    device: DeviceMeta
    scan: ScanMeta
    tags: List[TagMeta]

    segmentations: Optional[List[SegmentationGET]] = None
    model_segmentations: Optional[List[ModelSegmentationGET]] = None
    form_annotations: Optional[List[FormAnnotationGET]] = None

    # Nested attributes by model name then attribute name
    model_attrs: Dict[str, Dict[str, Any]]
    # Attributes without a model
    attrs: Dict[str, Any]
