"""Client render modes exposed as ORM pixel arrays."""

from __future__ import annotations

from types import SimpleNamespace

import numpy as np
import pytest

from eyened_orm.image_instance import ImageInstance
from eyened_orm.renderings import TARGET_HISTOGRAMS, render_pixel_array


def _rgb_disk(size: int = 64) -> tuple[np.ndarray, dict]:
    rgb = np.zeros((size, size, 3), dtype=np.uint8)
    yy, xx = np.ogrid[:size, :size]
    cy = cx = size / 2
    radius = size / 2 - 4
    mask = (yy - cy) ** 2 + (xx - cx) ** 2 <= radius**2
    rgb[mask] = (80, 40, 20)
    rgb[mask] += np.linspace(0, 40, mask.sum(), dtype=np.uint8)[:, None]
    roi = {
        "center": [cx, cy],
        "radius": radius,
        "min_x": 4,
        "max_x": size - 4,
        "min_y": 4,
        "max_y": size - 4,
        "lines": {},
        "hw": [size, size],
    }
    return rgb, roi


def test_target_histograms_have_256_bins():
    assert len(TARGET_HISTOGRAMS) == 3
    assert all(len(channel) == 256 for channel in TARGET_HISTOGRAMS)
    assert TARGET_HISTOGRAMS[0][6] == 2981
    assert TARGET_HISTOGRAMS[1][0] == 79
    assert TARGET_HISTOGRAMS[2][0] == 374


def test_original_returns_stored_pixels():
    rgb, roi = _rgb_disk()
    out = render_pixel_array(rgb, "Original", roi=roi)
    np.testing.assert_array_equal(out, rgb)


def test_color_balanced_maps_masked_pixels_toward_tvst_target():
    rgb, roi = _rgb_disk()
    out = render_pixel_array(rgb, "Color balanced", roi=roi)

    assert out.dtype == np.uint8
    assert out.shape == rgb.shape

    from rtnls_fundusprep.cfi_bounds import CFIBounds

    mask = CFIBounds(**roi, image=rgb).mask
    mean = out[mask].mean(axis=0)
    np.testing.assert_allclose(mean, [192.0, 96.0, 32.0], atol=8.0)


def test_red_replicates_the_red_channel():
    rgb, roi = _rgb_disk()
    out = render_pixel_array(rgb, "Red", roi=roi)
    np.testing.assert_array_equal(out[..., 0], rgb[..., 0])
    np.testing.assert_array_equal(out[..., 1], rgb[..., 0])
    np.testing.assert_array_equal(out[..., 2], rgb[..., 0])


def test_green_and_blue_replicate_their_channels():
    rgb, roi = _rgb_disk()
    green = render_pixel_array(rgb, "Green", roi=roi)
    blue = render_pixel_array(rgb, "Blue", roi=roi)
    np.testing.assert_array_equal(green[..., 0], rgb[..., 1])
    np.testing.assert_array_equal(blue[..., 2], rgb[..., 2])


def test_luminance_is_rec601_gray_replicated_to_rgb():
    rgb = np.array([[[10, 20, 30]]], dtype=np.uint8)
    out = render_pixel_array(rgb, "Luminance")
    expected = np.rint(0.299 * 10 + 0.587 * 20 + 0.114 * 30).astype(np.uint8)
    np.testing.assert_array_equal(out[0, 0], [expected, expected, expected])


def test_contrast_enhanced_and_sharpened_change_pixels_inside_roi():
    rgb, roi = _rgb_disk()
    enhanced = render_pixel_array(rgb, "Contrast enhanced", roi=roi)
    sharpened = render_pixel_array(rgb, "Sharpened", roi=roi)
    assert enhanced.shape == rgb.shape
    assert sharpened.shape == rgb.shape
    assert enhanced.dtype == np.uint8
    assert not np.array_equal(enhanced, rgb)
    assert not np.array_equal(sharpened, rgb)
    assert not np.array_equal(enhanced, sharpened)


def test_clahe_and_histogram_matched_return_uint8_rgb():
    rgb, roi = _rgb_disk()
    clahe = render_pixel_array(rgb, "CLAHE", roi=roi)
    matched = render_pixel_array(rgb, "Histogram matched", roi=roi)
    assert clahe.dtype == np.uint8
    assert matched.dtype == np.uint8
    assert clahe.shape == rgb.shape
    assert matched.shape == rgb.shape
    assert not np.array_equal(clahe, rgb)
    assert not np.array_equal(matched, rgb)


def test_unknown_render_mode_raises():
    rgb, roi = _rgb_disk()
    with pytest.raises(ValueError, match="Unknown render mode"):
        render_pixel_array(rgb, "Sepia", roi=roi)


def test_image_instance_rendered_pixel_array_uses_stored_pixels_and_roi():
    rgb, roi = _rgb_disk()
    image = SimpleNamespace(pixel_array=rgb, cfi_roi=roi, bounds=None)
    image.rendered_pixel_array = ImageInstance.rendered_pixel_array.__get__(
        image, ImageInstance
    )
    out = image.rendered_pixel_array("Red")
    np.testing.assert_array_equal(out[..., 0], rgb[..., 0])
    np.testing.assert_array_equal(image.pixel_array, rgb)
