from __future__ import annotations

import io
import os
import time
from typing import Any, Dict

import pymupdf as fitz  # PyMuPDF
from PIL import Image

ENGINE_PRESETS: Dict[str, Dict[str, Any]] = {
    "low": {
        "preset_id": 0,
        "name": "Preset 0 (Low Compression / Maximum Fidelity)",
        "target_image_dpi": 0.0,
        "target_mask_dpi": 0.0,
        "threshold_image_dpi": 0.0,
        "jpeg_quality": 80,
        "flate_level": 9,
        "resample_filter": Image.Resampling.LANCZOS,
    },
    "recommended": {
        "preset_id": 101,
        "name": "Preset 101 (Medium / Recommended Compression)",
        "target_image_dpi": 150.0,
        "target_mask_dpi": 150.0,
        "threshold_image_dpi": 150.0,
        "jpeg_quality": 60,
        "flate_level": 9,
        "resample_filter": Image.Resampling.LANCZOS,
    },
    "extreme": {
        "preset_id": 2,
        "name": "Preset 2 (Extreme Compression)",
        "target_image_dpi": 72.0,
        "target_mask_dpi": 150.0,
        "threshold_image_dpi": 82.5,
        "jpeg_quality": 70,
        "flate_level": 9,
        "resample_filter": Image.Resampling.LANCZOS,
    },
}


def compute_image_metrics(page: fitz.Page, xref: int, orig_w: int, orig_h: int):
    rects = page.get_image_rects(xref)
    if not rects:
        return 72.0, float(orig_w), float(orig_h), orig_w / 72.0, orig_h / 72.0, None
    rect = rects[0]
    w_pts = max(rect.width, 1.0)
    h_pts = max(rect.height, 1.0)
    w_in = w_pts / 72.0
    h_in = h_pts / 72.0
    dpi_x = orig_w / w_in
    dpi_y = orig_h / h_in
    effective_dpi = max(dpi_x, dpi_y)
    return effective_dpi, w_pts, h_pts, w_in, h_in, rect


def compress_pdf(
    input_path: str,
    output_path: str,
    level: str = "recommended",
    force_downsample: bool = False,
) -> Dict[str, Any]:
    level_key = (level or "recommended").lower()
    if level_key not in ENGINE_PRESETS:
        raise ValueError(
            f"Unknown compression level '{level}'. Choose from {list(ENGINE_PRESETS.keys())}"
        )

    cfg = ENGINE_PRESETS[level_key]
    target_dpi = cfg["target_image_dpi"]
    threshold_dpi = cfg["threshold_image_dpi"]
    jpeg_quality = cfg["jpeg_quality"]
    resample_filter = cfg["resample_filter"]

    start_time = time.perf_counter()
    input_bytes = os.path.getsize(input_path)

    doc = fitz.open(input_path)
    page_count = len(doc)
    processed_xrefs = set()
    images_modified = 0
    images_inspected = 0

    for page_idx in range(page_count):
        page = doc[page_idx]
        image_list = page.get_images(full=True)

        for img_info in image_list:
            xref = img_info[0]
            smask = img_info[1]
            if xref in processed_xrefs:
                continue
            processed_xrefs.add(xref)
            images_inspected += 1

            base_img = doc.extract_image(xref)
            if not base_img:
                continue

            orig_bytes = base_img["image"]
            orig_ext = base_img["ext"]
            orig_w = base_img["width"]
            orig_h = base_img["height"]
            orig_size = len(orig_bytes)

            effective_dpi, w_pts, h_pts, _, _, _ = compute_image_metrics(
                page, xref, orig_w, orig_h
            )

            should_downsample = (target_dpi > 0.0) and (effective_dpi > threshold_dpi)
            if should_downsample:
                target_w = max(1, int(round(w_pts * (target_dpi / 72.0))))
                target_h = max(1, int(round(h_pts * (target_dpi / 72.0))))
                target_w = min(target_w, orig_w)
                target_h = min(target_h, orig_h)
            else:
                target_w, target_h = orig_w, orig_h

            if target_dpi == 0.0 and orig_ext == "png":
                continue

            try:
                pil_img = Image.open(io.BytesIO(orig_bytes))
                has_alpha = pil_img.mode in ("RGBA", "LA") or (smask > 0)

                if (target_w, target_h) != (orig_w, orig_h):
                    pil_img = pil_img.resize((target_w, target_h), resample=resample_filter)

                out_buf = io.BytesIO()
                if has_alpha and smask == 0:
                    pil_img.save(out_buf, format="PNG", optimize=True, compress_level=9)
                else:
                    rgb_img = pil_img.convert("RGB")
                    rgb_img.save(
                        out_buf,
                        format="JPEG",
                        quality=jpeg_quality,
                        subsampling=2,
                        optimize=True,
                    )

                new_img_data = out_buf.getvalue()
                new_size = len(new_img_data)

                if (new_size < orig_size) or force_downsample:
                    page.replace_image(xref, stream=new_img_data)
                    images_modified += 1
            except Exception:
                continue

    current_meta = doc.metadata or {}
    current_meta["producer"] = "OpenPDF-Web"
    doc.set_metadata(current_meta)

    doc.save(
        output_path,
        garbage=4,
        deflate=True,
        deflate_images=True,
        deflate_fonts=True,
        clean=True,
        linear=False,
    )
    doc.close()

    elapsed = time.perf_counter() - start_time
    output_bytes = os.path.getsize(output_path)
    bytes_saved = max(0, input_bytes - output_bytes)
    reduction_pct = (bytes_saved / input_bytes) * 100.0 if input_bytes > 0 else 0.0

    return {
        "preset": level_key,
        "preset_id": cfg["preset_id"],
        "input_bytes": input_bytes,
        "output_bytes": output_bytes,
        "bytes_saved": bytes_saved,
        "reduction_pct": reduction_pct,
        "elapsed_sec": elapsed,
        "images_inspected": images_inspected,
        "images_modified": images_modified,
        "pages": page_count,
        "notes": (
            f"Preset '{level_key}': {images_modified}/{images_inspected} images recompressed; "
            f"size {input_bytes:,} -> {output_bytes:,} bytes ({reduction_pct:.1f}% reduction)."
        ),
    }
