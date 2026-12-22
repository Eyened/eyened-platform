"""Pixel arrays that match the viewer render modes.

The client computes these views in WebGL and a CLAHE worker. This module
reimplements the same transforms in NumPy so ORM callers can request them
with ``ImageInstance.rendered_pixel_array``.

Contrast enhanced and Sharpened follow the client shaders. ``CFIBounds`` in
``rtnls_fundusprep`` has a separate native implementation
(``contrast_enhance``, ``contrast_enhanced_5``, ``sharpened_5``) that is often
preferable for ORM and inference work.
"""

from __future__ import annotations

from typing import Any, Mapping

import cv2
import numpy as np

from eyened_orm.inference.utils import as_uint8_rgb

RENDER_MODES = (
    "Original",
    "Luminance",
    "Contrast enhanced",
    "Color balanced",
    "CLAHE",
    "Sharpened",
    "Histogram matched",
    "Red",
    "Green",
    "Blue",
)

_TARGET_MEAN = np.array([192.0, 96.0, 32.0], dtype=np.float32)
_TARGET_SPAN = np.array([128.0, 128.0, 32.0], dtype=np.float32)
_CLAHE_CLIP_LIMIT = 40
_MIRROR_MARGIN = 4.0


def render_pixel_array(
    pixel_array: np.ndarray,
    mode: str,
    *,
    roi: Mapping[str, Any] | None = None,
) -> np.ndarray:
    """Return ``pixel_array`` after applying a viewer render mode."""
    if mode not in RENDER_MODES:
        known = ", ".join(RENDER_MODES)
        raise ValueError(f"Unknown render mode {mode!r}. Expected one of: {known}")

    array = np.asarray(pixel_array)
    if mode == "Original":
        return array

    if _is_volume(array):
        if mode != "CLAHE":
            raise ValueError(
                f"Render mode {mode!r} is only defined for 2D images"
            )
        return np.stack(
            [_render_2d(slice_, "CLAHE", roi=None)[..., 0] for slice_ in array],
            axis=0,
        )

    return _render_2d(array, mode, roi=roi)


def _is_volume(array: np.ndarray) -> bool:
    return array.ndim == 3 and array.shape[-1] > 4


def _render_2d(
    array: np.ndarray,
    mode: str,
    *,
    roi: Mapping[str, Any] | None,
) -> np.ndarray:
    rgb = as_uint8_rgb(array)
    if mode == "Red":
        return _replicate_channel(rgb, 0)
    if mode == "Green":
        return _replicate_channel(rgb, 1)
    if mode == "Blue":
        return _replicate_channel(rgb, 2)
    if mode == "Luminance":
        gray = np.rint(
            0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
        ).astype(np.uint8)
        return np.stack([gray, gray, gray], axis=-1)
    if mode == "Color balanced":
        return _color_balanced(rgb, roi)
    if mode == "Histogram matched":
        return _histogram_matched(rgb, roi)
    if mode == "Contrast enhanced":
        return _contrast_enhance(rgb, roi, sharpen=False, contrast=4.0)
    if mode == "Sharpened":
        return _contrast_enhance(rgb, roi, sharpen=True, contrast=2.0)
    if mode == "CLAHE":
        return _clahe_rgb(rgb, roi)
    raise ValueError(f"Unknown render mode {mode!r}")


def _replicate_channel(rgb: np.ndarray, channel: int) -> np.ndarray:
    plane = rgb[..., channel]
    return np.stack([plane, plane, plane], axis=-1)


def _bounds_mask(rgb: np.ndarray, roi: Mapping[str, Any] | None) -> np.ndarray:
    height, width = rgb.shape[:2]
    if roi:
        from rtnls_fundusprep.cfi_bounds import CFIBounds

        payload = dict(roi)
        payload.setdefault("hw", (height, width))
        try:
            return np.asarray(CFIBounds(**payload, image=rgb).mask, dtype=bool)
        except (TypeError, ValueError, AssertionError, KeyError):
            pass
    center_x = width / 2
    center_y = height / 2
    radius = min(center_x, center_y) * 0.95
    yy, xx = np.ogrid[:height, :width]
    return (yy - center_y) ** 2 + (xx - center_x) ** 2 <= radius**2


def _color_balanced(
    rgb: np.ndarray, roi: Mapping[str, Any] | None
) -> np.ndarray:
    mask = _bounds_mask(rgb, roi)
    pixels = rgb[mask].astype(np.float32)
    if pixels.size == 0:
        pixels = rgb.reshape(-1, 3).astype(np.float32)
    mean = pixels.mean(axis=0)
    std = np.maximum(pixels.std(axis=0), 1e-6)
    out = _TARGET_MEAN + (_TARGET_SPAN / (4.0 * std)) * (
        rgb.astype(np.float32) - mean
    )
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def _roi_box(
    height: int, width: int, roi: Mapping[str, Any] | None
) -> tuple[float, float, float, int, int, int, int]:
    center_x = width / 2
    center_y = height / 2
    radius = min(center_x, center_y) * 0.95
    min_x, max_x, min_y, max_y = 0, width, 0, height
    if not roi:
        return center_x, center_y, radius, min_x, max_x, min_y, max_y
    try:
        center = roi["center"]
        center_x = float(center[0])
        center_y = float(center[1])
        radius = float(roi["radius"])
    except (KeyError, TypeError, ValueError, IndexError):
        return width / 2, height / 2, min(width, height) / 2 * 0.95, 0, width, 0, height

    if all(key in roi for key in ("min_x", "max_x", "min_y", "max_y")):
        min_x = int(roi["min_x"])
        max_x = int(roi["max_x"])
        min_y = int(roi["min_y"])
        max_y = int(roi["max_y"])
    else:
        from rtnls_fundusprep.cfi_bounds import CFIBounds

        payload = dict(roi)
        payload.setdefault("hw", (height, width))
        try:
            bounds = CFIBounds(**payload)
            min_x, max_x = int(bounds.min_x), int(bounds.max_x)
            min_y, max_y = int(bounds.min_y), int(bounds.max_y)
        except (TypeError, ValueError, AssertionError, KeyError):
            pass
    return center_x, center_y, radius, min_x, max_x, min_y, max_y


def _histogram_matched(
    rgb: np.ndarray, roi: Mapping[str, Any] | None
) -> np.ndarray:
    height, width = rgb.shape[:2]
    center_x, center_y, radius, min_x, max_x, min_y, max_y = _roi_box(
        height, width, roi
    )
    yy, xx = np.ogrid[:height, :width]
    mask = (
        (yy >= min_y)
        & (yy < max_y)
        & (xx >= min_x)
        & (xx < max_x)
        & ((yy - center_y) ** 2 + (xx - center_x) ** 2 <= radius**2)
    )
    out = np.empty_like(rgb)
    for channel in range(3):
        hist = np.bincount(rgb[..., channel][mask], minlength=256).astype(np.int32)
        lut = _match_histogram(hist, TARGET_HISTOGRAMS[channel])
        out[..., channel] = lut[rgb[..., channel]]
    return out


def _match_histogram(source_counts: np.ndarray, templ_counts: tuple[int, ...]) -> np.ndarray:
    templ_values = []
    templ_kept = []
    for intensity, count in enumerate(templ_counts):
        if count != 0:
            templ_kept.append(count)
            templ_values.append(intensity)
    src_quantiles = _bins_to_cdf(source_counts)
    tmpl_quantiles = _bins_to_cdf(np.asarray(templ_kept, dtype=np.int32))
    lut = np.empty(256, dtype=np.uint8)
    tmpl_values_arr = np.asarray(templ_values, dtype=np.float32)
    for intensity in range(256):
        lut[intensity] = int(
            np.clip(
                np.rint(
                    _interp(src_quantiles[intensity], tmpl_quantiles, tmpl_values_arr)
                ),
                0,
                255,
            )
        )
    return lut


def _bins_to_cdf(counts: np.ndarray) -> np.ndarray:
    cumulative = np.cumsum(counts, dtype=np.float64)
    total = cumulative[-1] if cumulative.size else 0.0
    if total == 0:
        return np.zeros_like(cumulative)
    return cumulative / total


def _interp(x: float, xp: np.ndarray, fp: np.ndarray) -> float:
    if xp.size == 0:
        raise ValueError("Arrays xp and fp must not be empty")
    if x <= xp[0]:
        return float(fp[0])
    if x >= xp[-1]:
        return float(fp[-1])
    index = int(np.searchsorted(xp, x, side="left"))
    x_lower = xp[index - 1]
    x_upper = xp[index]
    f_lower = fp[index - 1]
    f_upper = fp[index]
    if x_upper == x_lower:
        return float(f_lower)
    return float(f_lower + (f_upper - f_lower) * (x - x_lower) / (x_upper - x_lower))


def _contrast_enhance(
    rgb: np.ndarray,
    roi: Mapping[str, Any] | None,
    *,
    sharpen: bool,
    contrast: float,
) -> np.ndarray:
    """Match the client Contrast enhanced / Sharpened shaders.

    This is not the ``CFIBounds`` implementation. For ORM pipelines that do
    not need to match the viewer, prefer ``CFIBounds.contrast_enhance``,
    ``contrast_enhanced_5``, or ``sharpened_5``.
    """
    source = rgb.astype(np.float32) / 255.0
    mirrored = _mirror(source, roi) if roi else source
    blurred = _blur(mirrored, roi)
    if sharpen:
        out = source + contrast * (source - blurred)
    else:
        out = 0.5 + contrast * (source - blurred)
    return np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8)


def _mirror(image: np.ndarray, roi: Mapping[str, Any]) -> np.ndarray:
    height, width = image.shape[:2]
    center_x, center_y, radius, min_x, max_x, min_y, max_y = _roi_box(
        height, width, roi
    )
    yy, xx = np.mgrid[0:height, 0:width]
    pos_x = xx.astype(np.float32) + 0.5
    pos_y = yy.astype(np.float32) + 0.5

    diff_x = pos_x - center_x
    diff_y = pos_y - center_y
    radial = np.hypot(diff_x, diff_y)
    theta = np.arctan2(diff_y, diff_x)
    distance = radial - radius + _MIRROR_MARGIN
    mirrored_r = radius - _MIRROR_MARGIN - distance
    disk_x = np.where(distance >= 0.0, center_x + np.cos(theta) * mirrored_r, pos_x)
    disk_y = np.where(distance >= 0.0, center_y + np.sin(theta) * mirrored_r, pos_y)

    box_min_x = min_x + _MIRROR_MARGIN
    box_min_y = min_y + _MIRROR_MARGIN
    box_max_x = max_x - _MIRROR_MARGIN
    box_max_y = max_y - _MIRROR_MARGIN
    inside_disk = np.hypot(disk_x - center_x, disk_y - center_y) <= radius
    inside_box = (
        (disk_x > box_min_x)
        & (disk_x < box_max_x)
        & (disk_y > box_min_y)
        & (disk_y < box_max_y)
    )
    final_x = disk_x.copy()
    final_y = disk_y.copy()
    need_box = inside_disk & ~inside_box
    box_x = disk_x.copy()
    box_y = disk_y.copy()
    box_x = np.where(box_x < box_min_x, box_min_x + (box_min_x - box_x), box_x)
    box_x = np.where(box_x > box_max_x, box_max_x - (box_x - box_max_x), box_x)
    box_y = np.where(box_y < box_min_y, box_min_y + (box_min_y - box_y), box_y)
    box_y = np.where(box_y > box_max_y, box_max_y - (box_y - box_max_y), box_y)
    final_x = np.where(need_box, box_x, final_x)
    final_y = np.where(need_box, box_y, final_y)

    map_x = np.clip(final_x, 0.0, float(width)) / width * width - 0.5
    map_y = np.clip(final_y, 0.0, float(height)) / height * height - 0.5
    sampled = cv2.remap(
        image,
        map_x.astype(np.float32),
        map_y.astype(np.float32),
        interpolation=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    return sampled


def _blur(image: np.ndarray, roi: Mapping[str, Any] | None) -> np.ndarray:
    height, width = image.shape[:2]
    if roi and "radius" in roi:
        sigma = 0.05 * float(roi["radius"])
    else:
        sigma = 0.025 * min(width, height)
    kernel_size = min(int(np.ceil(sigma * 3)), 256)
    offsets = np.arange(kernel_size, dtype=np.float32)
    weights = np.exp(-0.5 * offsets * offsets / (sigma * sigma))
    weights /= weights[0] + 2.0 * weights[1:].sum()
    kernel = np.concatenate([weights[:0:-1], weights])
    blurred = cv2.sepFilter2D(
        image,
        ddepth=-1,
        kernelX=kernel,
        kernelY=kernel,
        borderType=cv2.BORDER_REPLICATE,
    )
    return blurred


def _clahe_tile_count(
    height: int, width: int, roi: Mapping[str, Any] | None
) -> int:
    tile_count = min(width, height) // 64
    if roi and roi.get("radius") is not None:
        roi_tile = int(float(roi["radius"]) // 32)
        if roi_tile > 0:
            tile_count = roi_tile
    return max(1, tile_count)


def _clahe_rgb(rgb: np.ndarray, roi: Mapping[str, Any] | None) -> np.ndarray:
    lab = _rgb_to_lab(rgb.astype(np.float32) / 255.0)
    lightness = np.clip(np.rint(lab[..., 0] / 100.0 * 255.0), 0, 255).astype(np.uint8)
    tile_count = _clahe_tile_count(rgb.shape[0], rgb.shape[1], roi)
    lightness = _apply_clahe(lightness, tile_count, _CLAHE_CLIP_LIMIT)
    lab = lab.copy()
    lab[..., 0] = lightness.astype(np.float32) / 255.0 * 100.0
    restored = _lab_to_rgb(lab)
    return np.clip(np.rint(restored * 255.0), 0, 255).astype(np.uint8)


def _apply_clahe(data: np.ndarray, tile_count: int, clip_limit: int) -> np.ndarray:
    height, width = data.shape
    tile_width = int(np.ceil(width / tile_count))
    tile_height = int(np.ceil(height / tile_count))
    cdfs = np.empty((tile_count, tile_count, 256), dtype=np.uint8)
    for ty in range(tile_count):
        for tx in range(tile_count):
            start_x = tx * tile_width
            start_y = ty * tile_height
            tile = data[
                start_y : min(start_y + tile_height, height),
                start_x : min(start_x + tile_width, width),
            ]
            hist = np.bincount(tile.ravel(), minlength=256).astype(np.int32)
            cdfs[ty, tx] = _clahe_cdf(_clip_histogram(hist, clip_limit))

    fy = np.arange(height) / tile_height - 0.5
    fx = np.arange(width) / tile_width - 0.5
    ty1 = np.clip(np.floor(fy).astype(int), 0, tile_count - 1)
    tx1 = np.clip(np.floor(fx).astype(int), 0, tile_count - 1)
    ty2 = np.minimum(ty1 + 1, tile_count - 1)
    tx2 = np.minimum(tx1 + 1, tile_count - 1)
    fx_grid = np.broadcast_to(fx, (height, width))
    fy_grid = np.broadcast_to(fy[:, None], (height, width))
    tx1g = np.broadcast_to(tx1, (height, width))
    ty1g = np.broadcast_to(ty1[:, None], (height, width))
    tx2g = np.broadcast_to(tx2, (height, width))
    ty2g = np.broadcast_to(ty2[:, None], (height, width))
    # TypeScript uses dx = fx - tx1 after clamping tx1 to 0, so edge dx/dy stay signed.
    dx = fx_grid - tx1g
    dy = fy_grid - ty1g

    v00 = cdfs[ty1g, tx1g, data]
    v10 = cdfs[ty1g, tx2g, data]
    v01 = cdfs[ty2g, tx1g, data]
    v11 = cdfs[ty2g, tx2g, data]
    blended = (
        (1 - dx) * (1 - dy) * v00
        + dx * (1 - dy) * v10
        + (1 - dx) * dy * v01
        + dx * dy * v11
    )
    return np.clip(np.rint(blended), 0, 255).astype(np.uint8)


def _clip_histogram(hist: np.ndarray, clip_limit: int) -> np.ndarray:
    excess = int(np.maximum(hist - clip_limit, 0).sum())
    clipped = np.minimum(hist, clip_limit)
    distribute = excess // 256
    remainder = excess % 256
    clipped = clipped + distribute
    if remainder:
        clipped[:remainder] += 1
    return clipped


def _clahe_cdf(hist: np.ndarray) -> np.ndarray:
    total = int(hist.sum())
    if total == 0:
        return np.zeros(256, dtype=np.uint8)
    cumulative = np.cumsum(hist)
    return np.clip(np.rint(cumulative / total * 255.0), 0, 255).astype(np.uint8)


def _rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    linear = np.where(
        rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4
    )
    r, g, b = linear[..., 0], linear[..., 1], linear[..., 2]
    y = _xyz_to_lab((0.2225045 * r + 0.7168786 * g + 0.0606169 * b) / 1.0)
    gray = (r == g) & (g == b)
    x = np.where(
        gray,
        y,
        _xyz_to_lab((0.4360747 * r + 0.3850649 * g + 0.1430804 * b) / 0.96422),
    )
    z = np.where(
        gray,
        y,
        _xyz_to_lab((0.0139322 * r + 0.0971045 * g + 0.7141733 * b) / 0.82521),
    )
    lab = np.empty_like(rgb)
    lab[..., 0] = 116.0 * y - 16.0
    lab[..., 1] = 500.0 * (x - y)
    lab[..., 2] = 200.0 * (y - z)
    return lab


def _xyz_to_lab(t: np.ndarray) -> np.ndarray:
    t1 = 6.0 / 29.0
    t2 = 3.0 * t1 * t1
    t3 = t1 * t1 * t1
    return np.where(t > t3, np.cbrt(t), t / t2 + 4.0 / 29.0)


def _lab_to_rgb(lab: np.ndarray) -> np.ndarray:
    luminance = lab[..., 0]
    a = lab[..., 1]
    b = lab[..., 2]
    base_y = (luminance + 16.0) / 116.0
    x = 0.96422 * _lab_to_xyz(base_y + a / 500.0)
    y = _lab_to_xyz(base_y)
    z = 0.82521 * _lab_to_xyz(base_y - b / 200.0)
    rgb = np.empty_like(lab)
    rgb[..., 0] = _linear_to_srgb(3.1338561 * x - 1.6168667 * y - 0.4906146 * z)
    rgb[..., 1] = _linear_to_srgb(-0.9787684 * x + 1.9161415 * y + 0.0334540 * z)
    rgb[..., 2] = _linear_to_srgb(0.0719453 * x - 0.2289914 * y + 1.4052427 * z)
    return rgb


def _lab_to_xyz(t: np.ndarray) -> np.ndarray:
    t1 = 6.0 / 29.0
    t2 = 3.0 * t1 * t1
    return np.where(t > t1, t**3, t2 * (t - 4.0 / 29.0))


def _linear_to_srgb(linear: np.ndarray) -> np.ndarray:
    srgb = np.where(
        linear <= 0.0031308,
        12.92 * linear,
        1.055 * np.power(np.clip(linear, 0, None), 1.0 / 2.4) - 0.055,
    )
    return srgb


TARGET_HISTOGRAMS = (
    (
        0, 0, 0, 0, 0, 0, 2981, 1659, 1193, 1577, 1322, 1223, 783, 953, 907, 818,
        843, 909, 652, 551, 535, 446, 555, 524, 482, 385, 314, 270, 287, 265, 301, 207,
        236, 240, 219, 222, 179, 182, 176, 150, 206, 155, 175, 183, 184, 182, 197, 189,
        167, 172, 160, 159, 140, 144, 135, 140, 169, 154, 151, 148, 136, 189, 129, 135,
        157, 145, 118, 117, 147, 122, 173, 220, 162, 158, 166, 162, 150, 124, 135, 125,
        190, 223, 118, 146, 167, 168, 183, 152, 176, 178, 154, 160, 227, 194, 198, 212,
        190, 165, 182, 204, 189, 194, 274, 241, 310, 275, 271, 457, 733, 935, 1307, 1789,
        2517, 2526, 2359, 2149, 2532, 4368, 4040, 4156, 4718, 5306, 6255, 7008, 7754, 7714, 7087, 7039,
        10208, 10038, 10230, 12061, 12391, 11947, 13370, 16092, 14854, 13050, 17464, 23283, 22859, 21840, 21103, 19378,
        24921, 23959, 25985, 27940, 31717, 26265, 34442, 38203, 46756, 52906, 36710, 43133, 55922, 53800, 47438, 42472,
        51112, 58716, 57270, 52419, 44353, 42452, 44005, 56226, 60840, 51762, 53753, 67388, 59464, 63488, 71947, 69048,
        63653, 60029, 59221, 58988, 52436, 47604, 35257, 31614, 32880, 31281, 33034, 25985, 21438, 20881, 19890, 18505,
        21453, 19618, 19377, 18451, 17254, 16817, 16020, 17429, 14076, 12447, 13683, 14177, 14717, 13301, 13205, 13838,
        11381, 8380, 5404, 2781, 1782, 1078, 719, 628, 531, 403, 318, 269, 256, 219, 112, 31,
        14, 10, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ),
    (
        79, 191, 541, 43, 25, 29, 186, 284, 438, 827, 1134, 1130, 855, 918, 1153, 954,
        960, 942, 1049, 857, 860, 858, 847, 946, 896, 818, 723, 621, 537, 730, 657, 630,
        659, 553, 542, 490, 484, 427, 403, 394, 549, 580, 667, 800, 951, 1148, 1389, 1658,
        2225, 3025, 3697, 3913, 3791, 3738, 3848, 6402, 8107, 9201, 11058, 12312, 14507, 17014, 19461, 18262,
        14710, 23432, 18524, 16347, 19559, 23978, 25117, 29242, 49808, 55139, 40668, 41906, 41320, 44558, 46467, 52589,
        51579, 78238, 69674, 55893, 57775, 65472, 88518, 75092, 54822, 77980, 72577, 57507, 71383, 61275, 43518, 61233,
        70405, 52248, 32669, 40989, 34613, 27331, 37955, 36795, 33760, 29024, 20863, 17644, 24940, 25035, 23310, 20909,
        21460, 20658, 19854, 12488, 10671, 15334, 16968, 16697, 16221, 14616, 13542, 13040, 18771, 13722, 10441, 7963,
        6077, 10285, 8455, 8907, 11531, 7819, 6602, 7413, 11502, 8763, 6796, 6791, 10007, 8016, 10090, 7639,
        7090, 9074, 6632, 9094, 7147, 8779, 6534, 6952, 4851, 6020, 5561, 3688, 4367, 3725, 3024, 2094,
        2398, 2085, 1557, 1371, 1201, 1065, 838, 633, 799, 617, 613, 571, 545, 485, 468, 603,
        514, 569, 595, 521, 545, 457, 514, 452, 486, 407, 491, 465, 353, 252, 273, 193,
        211, 222, 239, 245, 222, 163, 119, 109, 90, 41, 29, 9, 4, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ),
    (
        374, 291, 30, 91, 32, 112, 53, 120, 95, 178, 183, 365, 398, 449, 654, 767,
        1086, 1165, 1288, 1539, 1310, 1600, 1682, 1724, 1942, 1684, 1629, 1521, 2130, 3112, 3910, 4525,
        6090, 8738, 10650, 12826, 12751, 13304, 14776, 18430, 25068, 28779, 35016, 46925, 54890, 57193, 63179, 77344,
        88135, 92944, 90092, 86257, 88840, 80698, 72255, 81006, 105896, 110028, 107428, 93180, 82840, 83566, 80226, 67482,
        55413, 50092, 42835, 37013, 34666, 34881, 36174, 38601, 41109, 36806, 24495, 22930, 22198, 20156, 17167, 17577,
        18891, 21119, 19553, 13404, 12618, 13562, 14223, 12893, 10867, 12295, 12266, 10020, 9390, 10346, 9222, 9505,
        9751, 8827, 7561, 7036, 6462, 4713, 5229, 5825, 5354, 3880, 2615, 1879, 1940, 2065, 1754, 1730,
        1591, 1613, 1534, 1106, 1044, 1272, 1484, 1369, 1406, 1440, 1395, 1369, 1424, 1440, 1263, 964,
        899, 955, 890, 854, 729, 577, 599, 671, 701, 496, 505, 631, 573, 431, 445, 415,
        411, 355, 275, 281, 279, 226, 179, 191, 154, 190, 135, 77, 60, 47, 29, 11,
        2, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ),
)
