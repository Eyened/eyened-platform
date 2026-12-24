"""Render every ETDRS_masks field so each summary key maps to a grid region.

The figure is used by the published ETDRS subfields page. Re-run after a
change to the mask geometry:

    python orm/notebooks/plot_etdrs_subfields.py
"""

from __future__ import annotations

import argparse
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import ListedColormap
from matplotlib.patches import Patch

from eyened_orm.reports.etdrs_masks import ETDRS_masks

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = REPO_ROOT / "docs" / "src" / "assets" / "etdrs_subfields.png"

# 0.02 mm/pix keeps ring edges smooth on a canvas that still fits the 3 mm grid.
RESOLUTION = 0.02
HALF_EXTENT_MM = 3.6
SIZE = int(round(2 * HALF_EXTENT_MM / RESOLUTION))
FOVEA = SIZE / 2

FIELD_LABELS = {
    "CSF": "CSF  central subfield",
    "SIM": "SIM  superior inner",
    "NIM": "NIM  nasal inner",
    "TIM": "TIM  temporal inner",
    "IIM": "IIM  inferior inner",
    "SOM": "SOM  superior outer",
    "NOM": "NOM  nasal outer",
    "TOM": "TOM  temporal outer",
    "IOM": "IOM  inferior outer",
    "center": "center  r < 0.5 mm",
    "inner": "inner  0.5–1.5 mm",
    "outer": "outer  1.5–3 mm",
    "superior_grid": "superior_grid",
    "nasal_grid": "nasal_grid",
    "inferior_grid": "inferior_grid",
    "temporal_grid": "temporal_grid",
    "grid": "grid  r < 3 mm",
    "total": "total  whole image",
}

SUBFIELD_COLORS = {
    "CSF": "#4C78A8",
    "SIM": "#F58518",
    "NIM": "#E45756",
    "TIM": "#72B7B2",
    "IIM": "#54A24B",
    "SOM": "#EECA3B",
    "NOM": "#B279A2",
    "TOM": "#FF9DA6",
    "IOM": "#9D755D",
}

# Label positions in millimetres from the fovea; +y is inferior (image down).
SUBFIELD_LABEL_MM = {
    "CSF": (0.0, 0.0),
    "SIM": (0.0, -1.0),
    "IIM": (0.0, 1.0),
    "SOM": (0.0, -2.25),
    "IOM": (0.0, 2.25),
    "NIM": (1.0, 0.0),  # replaced per laterality
    "TIM": (-1.0, 0.0),
    "NOM": (2.25, 0.0),
    "TOM": (-2.25, 0.0),
}

HIGHLIGHT = "#4C78A8"
GRID_FILL = "#E6E6E6"
OUTSIDE = "#F7F7F7"


def make_masks(laterality: str) -> ETDRS_masks:
    return ETDRS_masks(
        h=SIZE,
        w=SIZE,
        fovea_x=FOVEA,
        fovea_y=FOVEA,
        resolution=RESOLUTION,
        laterality=laterality,
    )


def _extent():
    return (0, SIZE, SIZE, 0)


def _mm_to_px(dx_mm: float, dy_mm: float) -> tuple[float, float]:
    return FOVEA + dx_mm / RESOLUTION, FOVEA + dy_mm / RESOLUTION


def _style_axis(ax, masks: ETDRS_masks, laterality: str) -> None:
    ax.set_xlim(0, SIZE)
    ax.set_ylim(SIZE, 0)
    ax.set_aspect("equal")
    ax.set_xticks([])
    ax.set_yticks([])
    for spine in ax.spines.values():
        spine.set_color("#CCCCCC")
    masks.plot(ax, color="#333333", alpha=0.75)
    _draw_orientation(ax, laterality)


def _draw_orientation(ax, laterality: str) -> None:
    nasal_on_right = laterality == "R"
    left_label = "T" if nasal_on_right else "N"
    right_label = "N" if nasal_on_right else "T"
    pad = 0.22 / RESOLUTION
    kwargs = dict(ha="center", va="center", fontsize=7, color="#333333")
    ax.text(FOVEA, pad, "S", **kwargs)
    ax.text(FOVEA, SIZE - pad, "I", **kwargs)
    ax.text(pad, FOVEA, left_label, **kwargs)
    ax.text(SIZE - pad, FOVEA, right_label, **kwargs)


def _subfield_label_mm(name: str, laterality: str) -> tuple[float, float]:
    dx, dy = SUBFIELD_LABEL_MM[name]
    if name[0] in "NT" and laterality == "L":
        dx = -dx
    return dx, dy


def _draw_overview(ax, masks: ETDRS_masks, laterality: str) -> None:
    canvas = np.zeros((SIZE, SIZE), dtype=int)
    for index, name in enumerate(ETDRS_masks.subfields_9, start=1):
        canvas[getattr(masks, name)] = index
    colors = [OUTSIDE] + [SUBFIELD_COLORS[name] for name in ETDRS_masks.subfields_9]
    ax.imshow(canvas, cmap=ListedColormap(colors), vmin=0, vmax=9, extent=_extent())
    _style_axis(ax, masks, laterality)
    for name in ETDRS_masks.subfields_9:
        x, y = _mm_to_px(*_subfield_label_mm(name, laterality))
        ax.text(
            x,
            y,
            name,
            ha="center",
            va="center",
            fontsize=8,
            color="white" if name == "CSF" else "#1a1a1a",
            fontweight="medium",
        )
    eye = "Right eye (R)" if laterality == "R" else "Left eye (L)"
    ax.set_title(eye, fontsize=11, pad=6)


def _draw_field(ax, masks: ETDRS_masks, field: str, laterality: str) -> None:
    canvas = np.full((SIZE, SIZE), 0, dtype=int)
    canvas[masks.grid] = 1
    canvas[getattr(masks, field)] = 2
    ax.imshow(
        canvas,
        cmap=ListedColormap([OUTSIDE, GRID_FILL, HIGHLIGHT]),
        vmin=0,
        vmax=2,
        extent=_extent(),
    )
    _style_axis(ax, masks, laterality)
    ax.set_title(FIELD_LABELS[field], fontsize=8, pad=3)


def render(output: Path) -> Path:
    right = make_masks("R")
    left = make_masks("L")

    fig = plt.figure(figsize=(13.2, 14.8))
    fig.suptitle(
        "ETDRS_masks fields   ·   radii 0.5 / 1.5 / 3 mm from the fovea",
        fontsize=13,
        y=0.985,
    )

    overview = fig.add_gridspec(
        1, 2, left=0.04, right=0.96, top=0.94, bottom=0.70, wspace=0.12
    )
    _draw_overview(fig.add_subplot(overview[0, 0]), right, "R")
    _draw_overview(fig.add_subplot(overview[0, 1]), left, "L")

    fields = fig.add_gridspec(
        3, 6, left=0.03, right=0.97, top=0.67, bottom=0.12, hspace=0.38, wspace=0.18
    )
    for index, field in enumerate(ETDRS_masks.all_fields):
        row, col = divmod(index, 6)
        _draw_field(fig.add_subplot(fields[row, col]), right, field, "R")

    handles = [
        Patch(
            facecolor=SUBFIELD_COLORS[name],
            edgecolor="#333333",
            label=FIELD_LABELS[name],
        )
        for name in ETDRS_masks.subfields_9
    ]
    fig.legend(
        handles=handles,
        loc="lower center",
        ncol=3,
        frameon=False,
        fontsize=8,
        bbox_to_anchor=(0.5, 0.01),
    )

    output.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output, dpi=140)
    plt.close(fig)
    try:
        from PIL import Image

        Image.open(output).convert("RGB").save(output, optimize=True)
    except ImportError:
        pass
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"PNG path (default: {DEFAULT_OUTPUT})",
    )
    args = parser.parse_args()
    path = render(args.output)
    print(path)


if __name__ == "__main__":
    main()
