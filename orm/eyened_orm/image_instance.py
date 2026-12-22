import io
import json
import logging
import re
import secrets
import tempfile
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import TYPE_CHECKING, Any, ClassVar, Dict, List, Optional, Set
import warnings

import numpy as np
import pandas as pd
import pydicom
import SimpleITK as sitk
from PIL import Image
from rtnls_fundusprep.cfi_bounds import CFIBounds
from rtnls_fundusprep.transformation import ProjectiveTransform
from sqlalchemy import (
    event,
    FetchedValue,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    UniqueConstraint,
    func,
    select,
    text,
)
from sqlalchemy.dialects.mysql import BINARY, JSON, TEXT
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship
from sqlalchemy.types import CHAR

from eyened_orm.data_access import get_data_access_adapter

from .attribute_value_lookup_mixin import AttributeValueLookupMixin
from .base import Base
from .types import CurrentTimestampOnUpdate, OptionalEnum

logger = logging.getLogger(__name__)

if TYPE_CHECKING:
    from eyened_orm import Annotation, Creator, ImageInstanceTagLink, Series, Tag

BASE62_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
BASE36_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"


def _make_public_id(length: int = 12, alphabet: str = BASE36_ALPHABET) -> str:
    """
    Generates a randomPublicID. Used to identify the image in the API.
    """
    return "".join(secrets.choice(alphabet) for _ in range(length))


class Laterality(Enum):
    L = "L"
    R = "R"


class ModalityType(Enum):
    # thus far only encountered OP, OPT, SC
    # should perhaps be extended (https://dicom.nema.org/medical/Dicom/2024d/output/chtml/part16/chapter_D.html)
    # Ophthalmic Photography
    OP = "OP"
    # Ophthalmic Photography Tomography (used for OCT)
    OPT = "OPT"
    # Secondary Capture
    SC = "SC"


class Modality(Enum):
    # custom selection of commonly used ophthalmic modalities

    AdaptiveOptics = "AdaptiveOptics"
    ColorFundus = "ColorFundus"
    ColorFundusStereo = "ColorFundusStereo"
    RedFreeFundus = "RedFreeFundus"
    ExternalEye = "ExternalEye"
    LensPhotograph = "LensPhotograph"
    Ophthalmoscope = "Ophthalmoscope"

    Autofluorescence = "Autofluorescence"
    FluoresceinAngiography = "FluoresceinAngiography"
    ICGA = "ICGA"

    InfraredReflectance = "InfraredReflectance"
    BlueReflectance = "BlueReflectance"
    GreenReflectance = "GreenReflectance"

    OCT = "OCT"
    OCTA = "OCTA"


class ETDRSField(Enum):
    F1 = "F1"
    F2 = "F2"
    F3 = "F3"
    F4 = "F4"
    F5 = "F5"
    F6 = "F6"
    F7 = "F7"
    WF = "WF"
    UWF = "UWF"


class StorageBackend(Base):
    """
    Represents a storage backend for the platform.
    """

    __tablename__ = "StorageBackend"

    StorageBackendID: Mapped[int] = mapped_column(primary_key=True)
    # The key of the storage backend (identifier used in nginx configuration)
    Key: Mapped[str] = mapped_column(String(256), unique=True)
    # The kind of the storage backend
    # Currently supported kind: local (nginx fileserver), will add s3 in the future
    # Should perhaps be an enum?
    Kind: Mapped[str] = mapped_column(String(256))
    # placeholder for future configuration
    Config: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True, default=None)

    ImageStorages: Mapped[List["ImageStorage"]] = relationship(
        "eyened_orm.image_instance.ImageStorage",
        back_populates="StorageBackend",
        lazy="noload",
    )


class ImageStorage(Base):
    """
    Represents a storage location for an image.
    """

    __tablename__ = "ImageStorage"
    __table_args__ = (
        Index(
            "ix_ImageStorage_ImageInstanceID_IsPrimary", "ImageInstanceID", "IsPrimary"
        ),
        Index(
            "ix_ImageStorage_ImageInstanceID_Role", "ImageInstanceID", "Role"
        ),
        Index(
            "uq_ImageStorage_SOPInstanceUid",
            "SOPInstanceUid",
            unique=True,
        ),
        Index(
            "ObjectKey_StorageBackendID_UNIQUE",
            "ObjectKey",
            "StorageBackendID",
            unique=True,
        ),
    )

    ImageStorageID: Mapped[int] = mapped_column(primary_key=True)
    # The image instance that this storage location belongs to
    ImageInstanceID: Mapped[int] = mapped_column(
        ForeignKey("ImageInstance.ImageInstanceID")
    )
    # The storage backend that holds the image
    StorageBackendID: Mapped[int] = mapped_column(
        ForeignKey("StorageBackend.StorageBackendID")
    )
    # The key of the object in the storage backend
    ObjectKey: Mapped[str] = mapped_column(String(256))
    # The hash of the object
    Hash: Mapped[Optional[bytes]] = mapped_column(
        BINARY(32), nullable=True, default=None
    )
    # The checksum of the object
    Checksum: Mapped[Optional[str]] = mapped_column(
        String(128), nullable=True, default=None
    )

    # How to read the bytes: image/png, image/jpeg, dicom, png_series, binary, mhd.
    Format: Mapped[str] = mapped_column(String(256))

    # Whether this is the primary storage location for the image
    # Each image instance can have multiple storage locations, but only one can be primary
    # This is currently not enforced in the database however
    IsPrimary: Mapped[bool] = mapped_column(default=True, server_default=text("1"))

    # Channel of this file, such as angio_flow. Null when the file has no special channel.
    Role: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    # DICOM SOP Instance UID of this file. Unique per file; null for non-DICOM.
    SOPInstanceUid: Mapped[Optional[str]] = mapped_column(String(64))

    # Datetimes - automatically filled
    DateInserted: Mapped[datetime] = mapped_column(server_default=func.current_timestamp())
    DateModified: Mapped[Optional[datetime]] = mapped_column(
        server_default=CurrentTimestampOnUpdate(),
        server_onupdate=FetchedValue(),
        onupdate=func.now(),
    )

    ImageInstance: Mapped["ImageInstance"] = relationship(
        "eyened_orm.image_instance.ImageInstance",
        back_populates="ImageStorages",
        lazy="selectin",
    )
    StorageBackend: Mapped["StorageBackend"] = relationship(
        "eyened_orm.image_instance.StorageBackend",
        back_populates="ImageStorages",
        lazy="selectin",
    )


class ImageInstance(AttributeValueLookupMixin, Base):
    __tablename__ = "ImageInstance"
    __table_args__ = (
        Index("fk_ImageInstance_Series_Inactive1_idx", "SeriesID", "Inactive"),
        Index("fk_ImageInstance_DeviceInstance1_idx", "DeviceInstanceID"),
        Index("fk_ImageInstance_SourceInfo1_idx", "SourceInfoID"),
        Index("fk_ImageInstance_Modality1_idx", "ModalityID"),
        Index("fk_ImageInstance_Scan1_idx", "ScanID"),
        Index("fk_ImageInstance_Series1_idx", "SeriesID"),
        Index(
            "ix_ImageInstance_Modality_Inactive_Laterality",
            "Modality",
            "Inactive",
            "Laterality",
        ),
        Index(
            "ix_ImageInstance_Modality_Inactive_ETDRSField",
            "Modality",
            "Inactive",
            "ETDRSField",
        ),
        # The parent half of SubTaskImageLink's composite foreign key -- see the
        # equivalent on Patient for why InnoDB needs it declared.
        UniqueConstraint(
            "ImageInstanceID", "ProjectID", name="uq_ImageInstance_Image_Project"
        ),
        # Declared rather than left to InnoDB, which would create the
        # referencing-side index itself under a generated name no later
        # migration can predict or drop. Additional to
        # fk_ImageInstance_Series1_idx above, which indexes SeriesID alone.
        Index("ix_ImageInstance_Series_Project", "SeriesID", "ProjectID"),
        # This REPLACES the single-column FK that used to sit on SeriesID -- see
        # the equivalent on Study for why it cannot be added alongside it.
        ForeignKeyConstraint(
            ["SeriesID", "ProjectID"],
            ["Series.SeriesID", "Series.ProjectID"],
            name="fk_ImageInstance_Series_Project",
            onupdate="CASCADE",
            ondelete="CASCADE",
        ),
    )
    _name_column = "PublicID"

    ImageInstanceID: Mapped[int] = mapped_column(primary_key=True)
    # The public identifier of the image
    # This is used to identify the image in the API
    PublicID: Mapped[str] = mapped_column(
        CHAR(12),
        unique=True,
        nullable=False,
    )

    # The series that the image belongs to. No column-level ForeignKey: the key
    # on this column is the composite in __table_args__ above.
    SeriesID: Mapped[int]
    # Denormalized from Patient.ProjectID so that authorization scoping is an
    # indexed lookup rather than a five-hop join, held equal to the parent
    # Series' copy by the composite foreign key above; also populated by the
    # before_flush listener in authz/denormalization.py, which covers the
    # writers foreign-key sync never fires for. Deliberately no single-column
    # ForeignKey to Project: a second path straight to Project would let the two
    # disagree about which project this image is in.
    ProjectID: Mapped[int]
    # The source that the image belongs to (optional, not used by platform)
    SourceInfoID: Mapped[Optional[int]] = mapped_column(
        ForeignKey("SourceInfo.SourceInfoID"), nullable=True
    )
    # The device that the image was captured with
    DeviceInstanceID: Mapped[int] = mapped_column(
        ForeignKey("DeviceInstance.DeviceInstanceID")
    )
    # TODO: redundant with Modality enum
    ModalityID: Mapped[Optional[int]] = mapped_column(ForeignKey("Modality.ModalityID"))
    # Used for OCT to identify the scan type
    ScanID: Mapped[Optional[int]] = mapped_column(ForeignKey("Scan.ScanID"))

    # Image modality
    Modality: Mapped[Optional[Modality]] = mapped_column(OptionalEnum(Modality))

    # DICOM metadata. SOP Instance UID lives on ImageStorage (one per file).
    SOPClassUid: Mapped[Optional[str]] = mapped_column(String(64))
    PhotometricInterpretation: Mapped[Optional[str]] = mapped_column(String(64))
    SamplesPerPixel: Mapped[Optional[int]]

    # image dimensions
    # Note on image orientation conventions:
    #
    # The physical direction of Rows and Columns can differ between imaging modalities:
    #
    # CFI and other fundus imaging modalities (typically):
    #     - Rows: height in the fundus (superior <-> inferior)
    #     - Columns: width in the fundus (lateral <-> temporal)
    #     - NrOfFrames: 1 for single-frame images
    # OCT, for a raster/volume with horizontal B-scans:
    #     - Rows: height of the B-scan (vitreous <-> choroid)
    #     - Columns: width of the B-scan (lateral <-> temporal)
    #     - NrOfFrames: number of B-scans (superior <-> inferior for horizontal B-scan)

    Rows_y: Mapped[Optional[int]]  # Height of the image (in pixels)
    Columns_x: Mapped[Optional[int]]  # Width of the image (in pixels)
    NrOfFrames: Mapped[Optional[int]]  # Used to for number of B-scans in OCT

    # resolution (all in millimeters)
    SliceThickness: Mapped[
        Optional[float]
    ]  # Nominal slice thickness for raster OCT scans
    ResolutionAxial: Mapped[
        Optional[float]
    ]  # OCT-depth resolution (vitreous <-> choroid)
    ResolutionHorizontal: Mapped[
        Optional[float]
    ]  # Enface resolution (lateral <-> temporal)
    ResolutionVertical: Mapped[
        Optional[float]
    ]  # Enface resolution (superior <-> inferior)

    HorizontalFieldOfView: Mapped[Optional[float]]  # in degrees

    Laterality: Mapped[Optional[Laterality]] = mapped_column(
        OptionalEnum(Laterality)
    )  # L or R

    # As per DICOM specification: typically OP, OPT, SC
    DICOMModality: Mapped[Optional[ModalityType]] = mapped_column(
        OptionalEnum(ModalityType)
    )

    # Not used by platform? (1 = Optic Disc, 2 = Macula)
    # Overlaps with ETDRSField enum?
    AnatomicRegion: Mapped[Optional[int]]
    # F1-F7
    ETDRSField: Mapped[Optional[ETDRSField]] = mapped_column(OptionalEnum(ETDRSField))
    # 0 = non-angiography, 1 = angiography
    Angiography: Mapped[Optional[int]]

    # Date and time the acquisition of data started
    AcquisitionDateTime: Mapped[Optional[datetime]]

    PupilDilated: Mapped[Optional[bool]]

    # Relative filepath to the image file
    # Not used anymore, will be removed in the future
    DatasetIdentifier: Mapped[str] = mapped_column(String(256))

    # Alternative relative filepath to the image file
    # Not used anymore, will be removed in the future, add multiple ImageStorage objects instead
    AltDatasetIdentifier: Mapped[Optional[str]] = mapped_column(String(256))

    # identifier for the thumbnail, needs suffix for different sizes
    # path will be constructed as /thumbnails/{ThumbnailPath}_{size}.jpg
    # client expects size 144 and 540
    # see /images/{image_id}/thumbnail endpoint for more details
    #
    # When ThumbnailPath is NULL, the thumbnail generation code must be run on the image.
    # When ThumbnailPath is an empty string, the thumbnail generation failed for the image.
    #
    # Perhaps we can use an ImageStorage entry instead for more flexibility?
    # Or the platform can assume a default location based on public_id?
    ThumbnailPath: Mapped[Optional[str]] = mapped_column(String(256))

    # Used to link to IDs of the image in the source database
    # Should be removed in the future, perhaps use ImageStorage objects instead?
    OldPath: Mapped[Optional[str]] = mapped_column(String(256))
    FDAIdentifier: Mapped[Optional[int]]

    # Considered removed from the database (soft delete)
    Inactive: Mapped[bool] = mapped_column(default=False, server_default=text("0"))

    # Fundus-specific columns
    # will be removed in the future, using Attributes instead
    CFROI: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON)
    CFKeypoints: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON)
    CFQuality: Mapped[Optional[float]]

    # relationships:
    Series: Mapped["Series"] = relationship(
        "eyened_orm.series.Series", back_populates="ImageInstances", lazy="selectin"
    )
    ImageStorages: Mapped[List["ImageStorage"]] = relationship(
        "eyened_orm.image_instance.ImageStorage",
        back_populates="ImageInstance",
        passive_deletes=True,
        lazy="selectin",
    )
    SourceInfo: Mapped["SourceInfo"] = relationship(
        "eyened_orm.image_instance.SourceInfo",
        back_populates="ImageInstances",
        lazy="selectin",
    )
    DeviceInstance: Mapped["DeviceInstance"] = relationship(
        "eyened_orm.image_instance.DeviceInstance",
        back_populates="ImageInstances",
        lazy="selectin",
    )
    _Modality: Mapped[Optional["ModalityTable"]] = relationship(
        "eyened_orm.image_instance.ModalityTable", back_populates="ImageInstances"
    )
    Scan: Mapped[Optional["Scan"]] = relationship(
        "eyened_orm.image_instance.Scan",
        back_populates="ImageInstances",
        lazy="selectin",
    )

    # Datetimes - automatically filled
    DateInserted: Mapped[datetime] = mapped_column(server_default=func.current_timestamp())
    DateModified: Mapped[Optional[datetime]] = mapped_column(
        server_default=CurrentTimestampOnUpdate(),
        server_onupdate=FetchedValue(),
        onupdate=func.now(),
    )
    # DatePreprocessed is the date and time the image was last preprocessed
    DatePreprocessed: Mapped[Optional[datetime]]

    # relationships:
    Annotations: Mapped[List["Annotation"]] = relationship(
        "eyened_orm.annotation.Annotation",
        back_populates="ImageInstance",
        passive_deletes=True,
    )

    Segmentations: Mapped[List["Segmentation"]] = relationship(
        "eyened_orm.segmentation.Segmentation",
        back_populates="ImageInstance",
        passive_deletes=True,
    )

    ModelSegmentations: Mapped[List["ModelSegmentation"]] = relationship(
        "eyened_orm.segmentation.ModelSegmentation",
        back_populates="ImageInstance",
        passive_deletes=True,
    )

    FormAnnotations: Mapped[List["FormAnnotation"]] = relationship(
        "eyened_orm.form_annotation.FormAnnotation",
        back_populates="ImageInstance",
        passive_deletes=True,
    )

    SubTaskImageLinks: Mapped[List["SubTaskImageLink"]] = relationship(
        "eyened_orm.task.SubTaskImageLink",
        back_populates="ImageInstance",
        passive_deletes=True,
    )

    ImageInstanceTagLinks: Mapped[Set["ImageInstanceTagLink"]] = relationship(
        "eyened_orm.tag.ImageInstanceTagLink",
        back_populates="ImageInstance",
        lazy="selectin",
    )

    # attributes relationship
    AttributeValues: Mapped[List["AttributeValue"]] = relationship(
        "eyened_orm.attributes.AttributeValue",
        back_populates="ImageInstance",
        lazy="selectin",
        cascade="all, delete-orphan",
    )

    @property
    def shape(self) -> tuple[int, int, int]:
        return (self.NrOfFrames or 1, self.Rows_y, self.Columns_x)

    @property
    def is_3d(self) -> bool:
        return self.NrOfFrames is not None and self.NrOfFrames > 1

    @property
    def is_2d(self) -> bool:
        return not self.is_3d

    @property
    def Study(self):
        return self.Series.Study

    @property
    def date(self):
        return self.Study.StudyDate

    @property
    def Patient(self):
        return self.Study.Patient

    @property
    def PatientIdentifier(self):
        return self.Patient.PatientIdentifier

    @property
    def path(self) -> Path:
        adapter = get_data_access_adapter()
        return adapter.image_path(self)

    @property
    def SOPInstanceUid(self) -> Optional[str]:
        """SOP Instance UID of the primary file. The column lives on ImageStorage."""
        storage = self.primary_storage
        return storage.SOPInstanceUid if storage else None

    @property
    def primary_storage(self) -> Optional["ImageStorage"]:
        storages = getattr(self, "ImageStorages", None) or []
        for storage in storages:
            if storage.IsPrimary:
                return storage
        return None

    @property
    def storage_backend(self) -> Optional["StorageBackend"]:
        storage = self.primary_storage
        return storage.StorageBackend if storage else None

    @property
    def object_key(self) -> str:
        storage = self.primary_storage
        return storage.ObjectKey if storage and storage.ObjectKey else ""

    def get_thumbnail_filename(self, size: int) -> str:
        if not self.ThumbnailPath:
            raise ValueError("Image thumbnail path is missing")
        from eyened_orm.importer.thumbnails import thumbnail_filename

        return thumbnail_filename(self.ThumbnailPath, size)

    def get_thumbnail(self, size):
        adapter = get_data_access_adapter()
        raw = adapter.read_thumbnail(self, size=size)
        return Image.open(io.BytesIO(raw))

    def _cfi_attribute_value(self, spec) -> Any | None:
        """Latest available value for a ``run-cfi-models`` attribute (version-aware)."""
        return self.get_attribute_value(
            attribute_name=spec.attribute_name,
            producing_model_name=spec.model_name,
        )

    @property
    def cfi_roi(self) -> Optional[Dict[str, Any]]:
        from eyened_orm.inference.model_inputs import CFI_ROI_INPUT

        return self._cfi_attribute_value(CFI_ROI_INPUT)

    @property
    def cfi_keypoints(self) -> Optional[Dict[str, Any]]:
        from eyened_orm.inference.model_inputs import CFI_KEYPOINTS_INPUT

        return self._cfi_attribute_value(CFI_KEYPOINTS_INPUT)

    @property
    def cfi_odfd(self) -> Optional[float]:
        from eyened_orm.inference.model_inputs import CFI_ODFD_INPUT

        return self._cfi_attribute_value(CFI_ODFD_INPUT)

    @property
    def cfi_quality(self) -> Optional[float]:
        from eyened_orm.inference.model_inputs import CFI_QUALITY_INPUT

        return self._cfi_attribute_value(CFI_QUALITY_INPUT)

    @property
    def odfd(self) -> Optional[float]:
        return self.cfi_odfd

    @property
    def roi(self) -> Optional[Dict[str, Any]]:
        from eyened_orm.inference.attribute_value_outcome import (
            AttributeValueOutcome,
            attribute_value_outcome,
        )
        from eyened_orm.inference.model_inputs import (
            attribute_value_data,
            select_attribute_value,
        )

        av = self.find_attribute_value(
            attribute_name="CFI_ROI",
            producing_model_name="CFI_ROI",
        )
        if av is None:
            failed_av = select_attribute_value(
                self.AttributeValues,
                attribute_name="CFI_ROI",
                producing_model_name="CFI_ROI",
                require_available=False,
            )
            if (
                failed_av is not None
                and attribute_value_outcome(failed_av) == AttributeValueOutcome.FAILED
            ):
                logger.warning(
                    "Image %s: CFI_ROI computation failed (attribute value is empty)",
                    self.ImageInstanceID,
                )
            else:
                logger.warning(
                    "Image %s: CFI_ROI attribute not found (model has not run)",
                    self.ImageInstanceID,
                )
            return None

        roi = attribute_value_data(av)
        if not isinstance(roi, dict):
            return None
        # this may be missing in the database for older images
        if "hw" not in roi:
            roi["hw"] = (self.Rows_y, self.Columns_x)
        return roi

    @property
    def device_str(self):
        model = self.DeviceInstance.DeviceModel
        return f"{model.Manufacturer} {model.ManufacturerModelName}"

    @property
    def data_endpoint(self) -> str:
        return f"/api/images/{self.PublicID}/data"

    def _download_stream(self) -> io.BytesIO:
        adapter = get_data_access_adapter()
        raw = adapter.read_image_data(self)
        return io.BytesIO(raw)

    def _load_dicom_array(self) -> np.ndarray:
        ds = pydicom.dcmread(self._download_stream())
        return ds.pixel_array

    def _load_binary_array(self) -> np.ndarray:
        buf = self._download_stream()
        arr = np.frombuffer(buf.getbuffer(), dtype=np.uint8)
        return arr.reshape((-1, self.Rows_y, self.Columns_x), order="C")

    def _load_png_series_array(self) -> np.ndarray:
        storage = self.primary_storage
        adapter = get_data_access_adapter()
        meta_bytes = adapter.read_image_data(self, meta=True)
        meta_data = json.loads(meta_bytes.decode("utf-8"))
        source_id = storage.ObjectKey.split("/")[-1]
        try:
            for image in meta_data["images"]["images"]:
                if image["source_id"] == source_id:
                    n_files = len(image["contents"])
                    break
        except Exception as e:
            raise ValueError(
                f"Error parsing metadata for ImageInstance {self.ImageInstanceID}"
            ) from e

        def load_image(index: int) -> np.ndarray:
            raw = adapter.read_image_data(self, index=index)
            return np.array(Image.open(io.BytesIO(raw)))

        return np.array([load_image(i) for i in range(n_files)])

    def _load_single_image_array(self) -> np.ndarray:
        return np.array(Image.open(self._download_stream()))

    def _load_mhd_array(self) -> np.ndarray:
        adapter = get_data_access_adapter()
        mhd_bytes = adapter.read_image_data(self, meta=True)
        raw_bytes = adapter.read_image_data(self)
        mhd_text = mhd_bytes.decode("ascii", errors="ignore")
        # Ensure header points to the raw file we create.
        if re.search(r"(?im)^ElementDataFile\s*=", mhd_text):
            mhd_text = re.sub(
                r"(?im)^ElementDataFile\s*=.*$",
                "ElementDataFile = payload.raw",
                mhd_text,
            )
        else:
            mhd_text = mhd_text.rstrip() + "\nElementDataFile = payload.raw\n"
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            mhd_path = td_path / "image.mhd"
            raw_path = td_path / "payload.raw"
            mhd_path.write_text(mhd_text, encoding="ascii", errors="ignore")
            raw_path.write_bytes(raw_bytes)
            img = sitk.ReadImage(str(mhd_path))
            arr = sitk.GetArrayFromImage(img)
        return arr

    @property
    def pixel_array(self) -> np.ndarray:
        array = None
        format = self.primary_storage.Format
        if format == "dicom":
            array = self._load_dicom_array()
        elif format == "binary":
            array = self._load_binary_array()
        elif format == "png_series":
            array = self._load_png_series_array()
        elif format == "mhd":
            array = self._load_mhd_array()
        else:
            # assuming image format that PIL can handle
            array = self._load_single_image_array()
        self._update_image_dimensions(array)
        return array

    def rendered_pixel_array(self, mode: str) -> np.ndarray:
        """Return pixels after applying a viewer render mode.

        ``pixel_array`` stays the stored image. ``mode`` is one of the viewer
        names, for example ``\"Color balanced\"`` or ``\"CLAHE\"``.

        ``Contrast enhanced`` and ``Sharpened`` follow the client shaders.
        ``CFIBounds`` has a separate native contrast-enhancement implementation
        that is often preferable for ORM work; see ``bounds_with_image``.
        """
        from eyened_orm.renderings import render_pixel_array

        roi = self.cfi_roi if isinstance(self.cfi_roi, dict) else None
        if roi is not None and "hw" not in roi:
            roi = dict(roi)
            roi["hw"] = (self.Rows_y, self.Columns_x)
        return render_pixel_array(self.pixel_array, mode, roi=roi)

    def _update_image_dimensions(self, array: np.ndarray):
        shape = array.shape
        h = None
        w = None
        n_frames = None
        if len(shape) == 2:
            h, w = shape
        elif len(shape) == 3:
            if shape[2] > 4:
                n_frames, h, w = shape
            else:
                h, w, _ = shape
        else:
            print(f"Invalid shape: {shape}")
        if self.Rows_y is None:
            self.Rows_y = h
        else:
            if self.Rows_y != h:
                print(f"Rows_y mismatch: {self.Rows_y} != {h} for {self.ImageInstanceID}")
        if self.Columns_x is None:
            self.Columns_x = w
        else:
            if self.Columns_x != w:
                print(f"Columns_x mismatch: {self.Columns_x} != {w} for {self.ImageInstanceID}")
        if self.NrOfFrames is None:
            self.NrOfFrames = n_frames
        else:
            if self.NrOfFrames != n_frames:
                if n_frames is None and self.NrOfFrames == 1:
                    # we don't really have a convention for how to set NrOfFrames for single-frame images 
                    # e.g. for CFI or other 2D images, both None and 1 seem valid
                    pass
                else:
                    print(f"NrOfFrames mismatch: {self.NrOfFrames} != {n_frames} for {self.ImageInstanceID}")

    @property
    def bounds(self) -> Optional[CFIBounds]:
        if self.roi is None:
            return None
        return CFIBounds(**self.roi)

    @property
    def bounds_with_image(self) -> Optional[CFIBounds]:
        if self.roi is None:
            return None
        return CFIBounds(**self.roi, image=self.pixel_array)

    @property
    def _attrs_keypoints(self):
        from eyened_orm.inference.model_inputs import CFI_KEYPOINTS_INPUT

        kps = self._cfi_attribute_value(CFI_KEYPOINTS_INPUT)
        if kps is None:
            return None
        bounds = self.bounds
        if bounds is None:
            return kps
        kps = dict(kps)
        kps["prep_fovea_xy"] = (
            bounds.get_cropping_transform(1024)
            .apply([[kps["fovea_xy"][0], kps["fovea_xy"][1]]])[0]
            .tolist()
        )
        kps["prep_disc_edge_xy"] = (
            bounds.get_cropping_transform(1024)
            .apply([[kps["disc_edge_xy"][0], kps["disc_edge_xy"][1]]])[0]
            .tolist()
        )
        return kps

    @property
    def keypoints(self):
        if self.CFKeypoints is not None:
            return self.CFKeypoints
        return self._attrs_keypoints

    @property
    def quality(self):
        if self.CFQuality is not None:
            return self.CFQuality
        return self.cfi_quality

    def make_cropped_image(self, diameter: int = 1024) -> np.ndarray:
        if self.bounds is None:
            return None
        M, bounds = self.bounds.crop(diameter)
        return M.warp(self.pixel_array, (diameter, diameter))

    @property
    def cropping_transform(self) -> Optional[ProjectiveTransform]:
        if self.bounds is None:
            return None
        return self.bounds.get_cropping_transform(1024)

    @property
    def cropping_matrix(self) -> Optional[np.ndarray]:
        """3x3 transformation matrix from original image to 1024x1024 square space"""
        if self.bounds is None:
            return None
        return self.bounds.get_cropping_transform(1024).M

    @property
    def cropping_matrix_inverse(self) -> Optional[np.ndarray]:
        """3x3 transformation matrix from 1024x1024 square to original image space"""
        if self.bounds is None:
            return None
        return self.bounds.get_cropping_transform(1024).M_inv

    def calc_data_hash(self):
        """Return the hash of the image data"""
        import hashlib

        # Get the raw data as numpy array (from API via pixel_array)
        data = self.pixel_array

        # Ensure the array is contiguous in memory for consistent byte representation
        contiguous_data = np.ascontiguousarray(data)

        # Convert to bytes and calculate hash
        data_bytes = contiguous_data.tobytes()
        return hashlib.sha256(data_bytes).hexdigest()

    def calc_file_checksum(self):
        """Return the checksum of the file"""
        import hashlib

        md5_hash = hashlib.md5()

        # Stream the file from the API in chunks to avoid loading entire file into memory
        buf = self._download_stream()
        # Reset to start just in case
        buf.seek(0)
        while True:
            chunk = buf.read(4096)
            if not chunk:
                break
            md5_hash.update(chunk)
        return md5_hash.digest()

    @classmethod
    def _base_joins(cls, statement):
        """Add useful joins for ImageInstance queries."""
        from eyened_orm import Patient, Project, Series, Study

        return (
            statement.join(Series)
            .join(Study)
            .join(Patient)
            .join(Project)
            .outerjoin(Scan)
            .outerjoin(DeviceInstance)
            .outerjoin(DeviceModel)
        )

    def get_annotations_for_creator(self, creator: "Creator") -> List["Annotation"]:
        """
        Get all annotations for this image instance for a specific creator
        :param creator_id: ID of the creator
        :return: list of annotations
        """
        return [a for a in self.Annotations if a.CreatorID == creator.CreatorID]

    @classmethod
    def make_dataframe(cls, session: Session, image_ids: List[int]) -> pd.DataFrame:
        """Make a dataframe of image instances"""
        images = cls.by_ids(session, image_ids)
        return pd.DataFrame([im.to_dict() for im in images.values()])

    def tag(
        self,
        creator: "Creator",
        tag: "Tag",
        comment: Optional[str] = None,
    ) -> "ImageInstanceTagLink":
        """Create an image-tag link from existing creator and tag objects."""
        from eyened_orm.tag import ImageInstanceTagLink

        link = ImageInstanceTagLink(
            TagID=tag.TagID,
            ImageInstanceID=self.ImageInstanceID,
            CreatorID=creator.CreatorID,
            Comment=comment,
        )
        return link

    def make_tag(
        self,
        tag_name: str,
        creator_name: str,
        comment: Optional[str] = None,
        tag_description: Optional[str] = None,
    ) -> "ImageInstanceTagLink":
        """Create or reuse a tag and link it to this image instance."""
        from eyened_orm import Creator, Tag, TagType
        from eyened_orm.tag import ImageInstanceTagLink

        session = self.session
        tag_type = TagType.ImageInstance

        # Get or create creator
        creator = Creator.by_name(session, creator_name)
        if creator is None:
            creator = Creator(CreatorName=creator_name, IsHuman=True)
            session.add(creator)
            session.flush()

        # Get or create tag
        tag = Tag.by_column(session, TagName=tag_name, TagType=tag_type)
        if tag is None:
            if tag_description is None:
                raise ValueError(
                    f"Tag '{tag_name}' does not exist and tag_description is required for new tags"
                )
            tag = Tag(
                TagName=tag_name,
                TagType=tag_type,
                TagDescription=tag_description,
                CreatorID=creator.CreatorID,
            )
            session.add(tag)
            session.flush()
        elif tag_description is not None and tag.TagDescription != tag_description:
            raise ValueError(
                f"Tag '{tag_name}' exists with different description: '{tag.TagDescription}' != '{tag_description}'"
            )

        # Get or create link
        link = ImageInstanceTagLink.by_pk(session, (tag.TagID, self.ImageInstanceID))
        if link is None:
            link = ImageInstanceTagLink(
                TagID=tag.TagID,
                ImageInstanceID=self.ImageInstanceID,
                CreatorID=creator.CreatorID,
                Comment=comment,
            )
            session.add(link)
            session.flush()
        elif comment is not None:
            link.Comment = comment
            session.flush()

        return link

    def get_model_segmentation(
        self, *, model_name: str | None = None, model_id: int | None = None
    ):
        """
        Get the model segmentation for this image instance.
        :param model_name: Name of the model
        :param model_id: ID of the model
        :return: The model segmentation
        """
        for ms in self.ModelSegmentations:
            if ms.Model.ModelName == model_name:
                return ms
            if ms.Model.ModelID == model_id:
                return ms
        return None

    def infer_laterality_from_keypoints(
        self, cfi_keypoints: Dict[str, Any]
    ) -> Optional[Laterality]:
        x_fovea, _ = cfi_keypoints["fovea_xy"]
        x_disc, _ = cfi_keypoints["disc_edge_xy"]
        return Laterality.R if x_fovea < x_disc else Laterality.L

    def infer_ETDRS_field_from_keypoints(
        self, cfi_keypoints: Dict[str, Any]
    ) -> Optional[ETDRSField]:
        x_fovea, _ = cfi_keypoints["fovea_xy"]
        x_disc_edge, _ = cfi_keypoints["disc_edge_xy"]
        dx = x_disc_edge - x_fovea
        # estimate disc centre
        # assuming fovea is 4 disc-radii from disc edge
        x_disc_centre = x_disc_edge + dx / 4

        d = x_disc_centre / self.Columns_x
        f = x_fovea / self.Columns_x

        # F1 if disc centre is closer to image center than fovea is
        # F2 if fovea is closest to center
        return ETDRSField.F1 if abs(d - 0.5) < abs(f - 0.5) else ETDRSField.F2

    @property
    def attrs(self) -> Dict[str, Any]:
        """Attribute values for API payloads, using version-aware selection.

        Returns ``(attrs_flat, attrs_by_model)`` where each attribute appears
        at most once per scope. Modeled rows are selected by
        :func:`~eyened_orm.inference.model_inputs.select_attribute_value`
        (highest producing-model version among available rows). Rows with no
        producing model (e.g. device PhotoLocators) are returned in
        ``attrs_flat``.
        """
        from collections import defaultdict

        from eyened_orm.inference.model_inputs import (
            attribute_value_data,
            select_attribute_value,
        )

        grouped: dict[tuple[str | None, str], list] = defaultdict(list)
        for av in getattr(self, "AttributeValues", []) or []:
            attr_def = getattr(av, "AttributeDefinition", None)
            if not attr_def:
                continue
            producing_model = getattr(av, "ProducingModel", None)
            model_name = producing_model.ModelName if producing_model else None
            grouped[(model_name, attr_def.AttributeName)].append(av)

        attrs_by_model: dict[str, dict[str, object]] = {}
        attrs_flat: dict[str, object] = {}

        for (model_name, attr_name), candidates in grouped.items():
            if model_name is None:
                av = max(
                    (c for c in candidates if attribute_value_data(c) is not None),
                    key=lambda c: c.AttributeValueID,
                    default=None,
                )
            else:
                av = select_attribute_value(
                    candidates,
                    attribute_name=attr_name,
                    producing_model_name=model_name,
                )
            if av is None:
                continue
            value = attribute_value_data(av)
            if value is None:
                continue
            if model_name:
                attrs_by_model.setdefault(model_name, {})[attr_name] = value
            else:
                attrs_flat[attr_name] = value

        return attrs_flat, attrs_by_model


@event.listens_for(ImageInstance, "before_insert")
def _image_instance_set_public_id(mapper, connection, target) -> None:
    if target.PublicID:
        return

    # Retry ID generation until we find one that is not yet used.
    for _ in range(10):
        target.PublicID = _make_public_id()
        if not connection.scalar(
            select(ImageInstance.PublicID).where(
                ImageInstance.PublicID == target.PublicID
            )
        ):
            break
    else:
        raise ValueError("Failed to generate a unique public ID")


def _warn_deprecated_imageinstance_attr(message: str):
    def _listener(target, value, oldvalue, initiator):
        warnings.warn(message, DeprecationWarning, stacklevel=3)
        return value

    return _listener


_DEPRECATED_IMAGEINSTANCE_ATTRS = {
    "DatasetIdentifier": "ImageInstance.DatasetIdentifier is deprecated. Use ImageStorages instead.",
    "AltDatasetIdentifier": "ImageInstance.AltDatasetIdentifier is deprecated. Use ImageStorages instead.",
    "ThumbnailPath": "ImageInstance.ThumbnailPath is deprecated and will be removed in a future release.",
    "OldPath": "ImageInstance.OldPath is deprecated and will be removed in a future release.",
    "FDAIdentifier": "ImageInstance.FDAIdentifier is deprecated and will be removed in a future release.",
}

for _attr_name, _message in _DEPRECATED_IMAGEINSTANCE_ATTRS.items():
    event.listen(
        getattr(ImageInstance, _attr_name),
        "set",
        _warn_deprecated_imageinstance_attr(_message),
        retval=True,
    )


class DeviceModel(Base):
    __tablename__ = "DeviceModel"
    __table_args__ = (
        Index(
            "ManufacturerManufacturerModelName_UNIQUE",
            "Manufacturer",
            "ManufacturerModelName",
            unique=True,
        ),
    )
    _name_column: ClassVar[str] = "ManufacturerModelName"

    DeviceModelID: Mapped[int] = mapped_column(primary_key=True)
    Manufacturer: Mapped[str] = mapped_column(String(45))
    ManufacturerModelName: Mapped[str] = mapped_column(String(45))

    DeviceInstances: Mapped[List["DeviceInstance"]] = relationship(
        "eyened_orm.image_instance.DeviceInstance", back_populates="DeviceModel"
    )

    @classmethod
    def by_manufacturer(
        cls, Manufacturer: str, ManufacturerModelName: str, session: Session
    ) -> Optional["DeviceModel"]:
        return session.scalar(
            select(cls).where(
                DeviceModel.Manufacturer == Manufacturer,
                DeviceModel.ManufacturerModelName == ManufacturerModelName,
            )
        )


class DeviceInstance(Base):
    __tablename__ = "DeviceInstance"
    __table_args__ = (
        Index(
            "DeviceModelIDDescription_UNIQUE",
            "DeviceModelID",
            "Description",
            unique=True,
        ),
    )

    DeviceInstanceID: Mapped[int] = mapped_column(primary_key=True)
    DeviceModelID: Mapped[int] = mapped_column(ForeignKey("DeviceModel.DeviceModelID"))
    SerialNumber: Mapped[Optional[str]] = mapped_column(TEXT)
    Description: Mapped[str] = mapped_column(String(256))

    DeviceModel: Mapped["DeviceModel"] = relationship(
        "eyened_orm.image_instance.DeviceModel",
        back_populates="DeviceInstances",
        lazy="selectin",
    )

    ImageInstances: Mapped[List[ImageInstance]] = relationship(
        "eyened_orm.image_instance.ImageInstance", back_populates="DeviceInstance"
    )


class SourceInfo(Base):
    __tablename__ = "SourceInfo"
    _name_column: ClassVar[str] = "SourceName"

    SourceInfoID: Mapped[int] = mapped_column(primary_key=True)
    SourceName: Mapped[str] = mapped_column(String(64), unique=True)

    SourcePath: Mapped[str] = mapped_column(String(250), unique=True)
    ThumbnailPath: Mapped[Optional[str]] = mapped_column(
        String(250), unique=True, nullable=True
    )

    ImageInstances: Mapped[List["ImageInstance"]] = relationship(
        "eyened_orm.image_instance.ImageInstance", back_populates="SourceInfo"
    )


class ModalityTable(Base):
    __tablename__ = "Modality"
    _name_column: ClassVar[str] = "ModalityTag"

    ModalityID: Mapped[int] = mapped_column(primary_key=True)
    ModalityTag: Mapped[str] = mapped_column(String(40), unique=True)

    ImageInstances: Mapped[List["ImageInstance"]] = relationship(
        "eyened_orm.image_instance.ImageInstance", back_populates="_Modality"
    )

    @classmethod
    def by_tag(cls, ModalityTag: str, session: Session) -> Optional["ModalityTable"]:
        return cls.by_column(session, ModalityTag=ModalityTag)


class Scan(Base):
    __tablename__ = "Scan"
    _name_column: ClassVar[str] = "ScanMode"

    ScanID: Mapped[int] = mapped_column(primary_key=True)
    ScanMode: Mapped[str] = mapped_column(String(40), unique=True)

    ImageInstances: Mapped[List["ImageInstance"]] = relationship(
        "eyened_orm.image_instance.ImageInstance", back_populates="Scan"
    )

    @classmethod
    def by_mode(cls, ScanMode: str, session: Session) -> Optional["Scan"]:
        return cls.by_column(session, ScanMode=ScanMode)
