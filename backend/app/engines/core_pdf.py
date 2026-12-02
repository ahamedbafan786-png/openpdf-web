from __future__ import annotations

import base64
import difflib
import io
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

import pymupdf as fitz  # PyMuPDF
from PIL import Image, ImageChops, ImageDraw, ImageFont

from app.config import detect_binaries


def _parse_color(color_val: Any, default: Tuple[float, float, float] = (0.0, 0.0, 0.0)) -> Tuple[float, float, float]:
    if color_val is None:
        return default
    if isinstance(color_val, str):
        s = color_val.strip().lstrip("#")
        if len(s) == 3:
            s = "".join(c * 2 for c in s)
        if len(s) == 6:
            try:
                r = int(s[0:2], 16) / 255.0
                g = int(s[2:4], 16) / 255.0
                b = int(s[4:6], 16) / 255.0
                return (r, g, b)
            except ValueError:
                return default
    if isinstance(color_val, (list, tuple)) and len(color_val) >= 3:
        vals = [float(x) for x in color_val[:3]]
        if any(v > 1.0 for v in vals):
            vals = [max(0.0, min(1.0, v / 255.0)) for v in vals]
        else:
            vals = [max(0.0, min(1.0, v)) for v in vals]
        return (vals[0], vals[1], vals[2])
    return default


def parse_page_spec(spec: Any, total_pages: int) -> List[int]:
    """Parse 1-based page spec ('1-3,5', [1,3], 'all', None) into 0-based indices."""
    if total_pages <= 0:
        return []
    if spec is None or (isinstance(spec, str) and spec.strip().lower() in ("", "all")):
        return list(range(total_pages))

    indices: List[int] = []
    if isinstance(spec, int):
        if 1 <= spec <= total_pages:
            return [spec - 1]
        raise ValueError(f"Page number {spec} out of range (1..{total_pages}).")

    if isinstance(spec, (list, tuple)):
        for item in spec:
            if isinstance(item, int):
                if not (1 <= item <= total_pages):
                    raise ValueError(f"Page number {item} out of range (1..{total_pages}).")
                indices.append(item - 1)
            elif isinstance(item, str):
                indices.extend(parse_page_spec(item, total_pages))
        return indices

    if isinstance(spec, str):
        parts = [p.strip() for p in spec.split(",") if p.strip()]
        for part in parts:
            if "-" in part:
                bounds = part.split("-", 1)
                start_s = bounds[0].strip().lower()
                end_s = bounds[1].strip().lower()
                start = 1 if start_s in ("", "start") else int(start_s)
                end = total_pages if end_s in ("", "end", "last") else int(end_s)
                if start < 1 or end > total_pages or start > end:
                    raise ValueError(f"Invalid page range '{part}' for {total_pages}-page document.")
                indices.extend(range(start - 1, end))
            else:
                p = total_pages if part.lower() in ("end", "last") else int(part)
                if not (1 <= p <= total_pages):
                    raise ValueError(f"Page number {p} out of range (1..{total_pages}).")
                indices.append(p - 1)
        return indices

    raise ValueError(f"Unsupported page specification: {spec!r}")


def parse_range_groups(spec: str, total_pages: int) -> List[List[int]]:
    """Parse '1-3, 4-5, 7' into groups of 0-based page indices."""
    groups: List[List[int]] = []
    for part in [p.strip() for p in spec.split(",") if p.strip()]:
        groups.append(parse_page_spec(part, total_pages))
    if not groups:
        raise ValueError("No valid page ranges provided.")
    return groups


def resolve_rect(
    box: Any,
    page_rect: fitz.Rect,
    unit: str = "normalized",
) -> fitz.Rect:
    """Convert [x0, y0, x1, y1] (normalized 0..1 or points) from top-left into fitz.Rect."""
    if isinstance(box, dict):
        if all(k in box for k in ("x0", "y0", "x1", "y1")):
            coords = [float(box["x0"]), float(box["y0"]), float(box["x1"]), float(box["y1"])]
        elif all(k in box for k in ("x", "y", "width", "height")):
            x = float(box["x"])
            y = float(box["y"])
            coords = [x, y, x + float(box["width"]), y + float(box["height"])]
        else:
            raise ValueError(f"Invalid box dict: {box!r}")
    elif isinstance(box, (list, tuple)) and len(box) == 4:
        coords = [float(c) for c in box]
    else:
        raise ValueError(f"Invalid bounding box: {box!r}")

    x0, y0, x1, y1 = coords
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)

    unit_clean = (unit or "normalized").strip().lower()
    if unit_clean == "normalized":
        rx0 = max(0.0, min(1.0, x0)) * page_rect.width
        ry0 = max(0.0, min(1.0, y0)) * page_rect.height
        rx1 = max(0.0, min(1.0, x1)) * page_rect.width
        ry1 = max(0.0, min(1.0, y1)) * page_rect.height
    elif unit_clean == "points":
        rx0, ry0, rx1, ry1 = x0, y0, x1, y1
    else:
        raise ValueError(f"Unsupported coordinate unit '{unit}'. Use 'normalized' or 'points'.")

    rect = fitz.Rect(rx0, ry0, rx1, ry1)
    if rect.is_empty or rect.width < 0.5 or rect.height < 0.5:
        raise ValueError(f"Bounding box has zero or tiny area: {box!r}")
    return rect


def merge_pdfs(input_paths: List[str], output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    if not input_paths:
        raise ValueError("At least one PDF file is required to merge.")
    opts = options or {}
    order = opts.get("order")

    ordered_paths = list(input_paths)
    if isinstance(order, list) and order:
        if all(isinstance(i, int) for i in order):
            ordered_paths = [input_paths[i] for i in order if 0 <= i < len(input_paths)]

    merged = fitz.open()
    for path in ordered_paths:
        src = fitz.open(path)
        merged.insert_pdf(src)
        src.close()

    total_pages = len(merged)
    merged.save(output_path, garbage=4, deflate=True)
    merged.close()
    return {
        "pages": total_pages,
        "notes": f"Merged {len(ordered_paths)} documents into {total_pages} pages.",
    }


def split_pdf(input_path: str, output_dir: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    mode = (opts.get("mode") or "").strip().lower()
    ranges_spec = opts.get("ranges") or opts.get("pages")
    fixed_count = opts.get("fixed_count") or opts.get("fixed_size") or opts.get("pages_per_split") or opts.get("every")
    merge_ranges = bool(opts.get("merge_ranges", opts.get("merge_output", False)))

    if not mode:
        if ranges_spec:
            mode = "ranges"
        elif fixed_count:
            mode = "fixed"
        else:
            mode = "extract_all"

    doc = fitz.open(input_path)
    total_pages = len(doc)
    stem = Path(input_path).stem

    if mode == "remove":
        if not ranges_spec:
            doc.close()
            raise ValueError("'ranges' or 'pages' is required when mode='remove'.")
        to_remove = set(parse_page_spec(ranges_spec, total_pages))
        keep = [i for i in range(total_pages) if i not in to_remove]
        if not keep:
            doc.close()
            raise ValueError("Cannot remove all pages from the document.")
        out_doc = fitz.open()
        for idx in keep:
            out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
        out_path = os.path.join(output_dir, f"{stem}_split.pdf")
        out_doc.save(out_path, garbage=4, deflate=True)
        out_doc.close()
        doc.close()
        return {
            "output_path": out_path,
            "filename": os.path.basename(out_path),
            "content_type": "application/pdf",
            "pages": len(keep),
            "notes": f"Removed {len(to_remove)} page(s); {len(keep)} remaining.",
        }

    groups: List[List[int]] = []
    if mode == "extract_all":
        groups = [[i] for i in range(total_pages)]
    elif mode == "fixed":
        n = int(fixed_count or 1)
        if n < 1:
            doc.close()
            raise ValueError("fixed_count must be >= 1.")
        groups = [list(range(i, min(i + n, total_pages))) for i in range(0, total_pages, n)]
    elif mode == "ranges":
        if not ranges_spec:
            doc.close()
            raise ValueError("'ranges' is required when mode='ranges'.")
        if isinstance(ranges_spec, str):
            groups = parse_range_groups(ranges_spec, total_pages)
        else:
            groups = [parse_page_spec(ranges_spec, total_pages)]
        if merge_ranges:
            flat = [idx for grp in groups for idx in grp]
            groups = [flat]
    else:
        doc.close()
        raise ValueError(f"Unsupported split mode '{mode}'.")

    if len(groups) == 1 and (mode == "ranges" and merge_ranges or opts.get("single_pdf", False)):
        out_doc = fitz.open()
        for idx in groups[0]:
            out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
        out_path = os.path.join(output_dir, f"{stem}_split.pdf")
        out_doc.save(out_path, garbage=4, deflate=True)
        out_doc.close()
        doc.close()
        return {
            "output_path": out_path,
            "filename": os.path.basename(out_path),
            "content_type": "application/pdf",
            "pages": len(groups[0]),
            "notes": f"Extracted {len(groups[0])} pages into a single PDF.",
        }

    zip_path = os.path.join(output_dir, f"{stem}_split.zip")
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, grp in enumerate(groups, start=1):
            part_doc = fitz.open()
            for p_idx in grp:
                part_doc.insert_pdf(doc, from_page=p_idx, to_page=p_idx)
            part_bytes = part_doc.tobytes(garbage=4, deflate=True)
            part_doc.close()
            zf.writestr(f"{stem}_part_{idx:03d}.pdf", part_bytes)

    doc.close()
    return {
        "output_path": zip_path,
        "filename": os.path.basename(zip_path),
        "content_type": "application/zip",
        "pages": total_pages,
        "notes": f"Split {total_pages} pages into {len(groups)} PDF files (ZIP).",
    }


def organize_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    doc = fitz.open(input_path)
    total_pages = len(doc)

    pages_spec = opts.get("pages")
    rotations_map = opts.get("rotations") or {}
    delete_pages = set(parse_page_spec(opts.get("delete_pages"), total_pages)) if opts.get("delete_pages") else set()

    plan: List[Tuple[int, int]] = []
    if isinstance(pages_spec, list) and pages_spec:
        for item in pages_spec:
            if isinstance(item, dict):
                p_num = int(item.get("page", 1))
                rot = int(item.get("rotate", item.get("rotation", 0)))
                if not (1 <= p_num <= total_pages):
                    doc.close()
                    raise ValueError(f"Page {p_num} out of range (1..{total_pages}).")
                if (p_num - 1) not in delete_pages:
                    plan.append((p_num - 1, rot))
            elif isinstance(item, int):
                if not (1 <= item <= total_pages):
                    doc.close()
                    raise ValueError(f"Page {item} out of range (1..{total_pages}).")
                if (item - 1) not in delete_pages:
                    rot = int(rotations_map.get(str(item), rotations_map.get(item, 0)))
                    plan.append((item - 1, rot))
    else:
        for i in range(total_pages):
            if i not in delete_pages:
                rot = int(rotations_map.get(str(i + 1), rotations_map.get(i + 1, 0)))
                plan.append((i, rot))

    if not plan:
        doc.close()
        raise ValueError("Resulting document has 0 pages.")

    out_doc = fitz.open()
    for p_idx, rot in plan:
        out_doc.insert_pdf(doc, from_page=p_idx, to_page=p_idx)
        if rot % 360 != 0:
            page = out_doc[-1]
            page.set_rotation((page.rotation + rot) % 360)

    out_pages = len(out_doc)
    out_doc.save(output_path, garbage=4, deflate=True)
    out_doc.close()
    doc.close()

    return {
        "pages": out_pages,
        "notes": f"Organized PDF to {out_pages} pages.",
    }


def remove_pages_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    spec = opts.get("pages") or opts.get("ranges")
    if not spec:
        raise ValueError("'pages' option is required for remove_pages.")

    doc = fitz.open(input_path)
    total_pages = len(doc)
    to_remove = set(parse_page_spec(spec, total_pages))
    keep = [i for i in range(total_pages) if i not in to_remove]
    if not keep:
        doc.close()
        raise ValueError("Cannot remove all pages from the document.")

    out_doc = fitz.open()
    for idx in keep:
        out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
    out_doc.save(output_path, garbage=4, deflate=True)
    out_doc.close()
    doc.close()

    return {
        "pages": len(keep),
        "notes": f"Removed {len(to_remove)} page(s); {len(keep)} pages remain.",
    }


def extract_pages_pdf(input_path: str, output_dir: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    spec = opts.get("pages") or opts.get("ranges") or "all"
    separate = bool(opts.get("separate", False))

    doc = fitz.open(input_path)
    total_pages = len(doc)
    selected = parse_page_spec(spec, total_pages)
    if not selected:
        doc.close()
        raise ValueError("No pages selected for extraction.")

    stem = Path(input_path).stem
    if separate:
        zip_path = os.path.join(output_dir, f"{stem}_extracted.zip")
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for p_idx in selected:
                p_doc = fitz.open()
                p_doc.insert_pdf(doc, from_page=p_idx, to_page=p_idx)
                zf.writestr(f"{stem}_page_{p_idx + 1:03d}.pdf", p_doc.tobytes(garbage=4, deflate=True))
                p_doc.close()
        doc.close()
        return {
            "output_path": zip_path,
            "filename": os.path.basename(zip_path),
            "content_type": "application/zip",
            "pages": len(selected),
            "notes": f"Extracted {len(selected)} separate PDF pages (ZIP).",
        }

    out_doc = fitz.open()
    for p_idx in selected:
        out_doc.insert_pdf(doc, from_page=p_idx, to_page=p_idx)
    out_path = os.path.join(output_dir, f"{stem}_extracted.pdf")
    out_doc.save(out_path, garbage=4, deflate=True)
    out_doc.close()
    doc.close()
    return {
        "output_path": out_path,
        "filename": os.path.basename(out_path),
        "content_type": "application/pdf",
        "pages": len(selected),
        "notes": f"Extracted {len(selected)} pages into PDF.",
    }


def rotate_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    angle = int(opts.get("angle", 90))
    pages_spec = opts.get("pages", "all")
    per_page = opts.get("per_page") or {}

    doc = fitz.open(input_path)
    total_pages = len(doc)
    target_indices = set(parse_page_spec(pages_spec, total_pages))

    rotated_count = 0
    for i in range(total_pages):
        page = doc[i]
        p_angle = per_page.get(str(i + 1), per_page.get(i + 1))
        if p_angle is not None:
            delta = int(p_angle)
        elif i in target_indices:
            delta = angle
        else:
            delta = 0

        if delta % 360 != 0:
            page.set_rotation((page.rotation + delta) % 360)
            rotated_count += 1

    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": total_pages,
        "notes": f"Rotated {rotated_count} of {total_pages} pages.",
    }


def crop_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    unit = opts.get("unit", "normalized")
    default_box = opts.get("box") or opts.get("rect")
    crops_list = opts.get("crops")
    pages_spec = opts.get("pages", "all")

    doc = fitz.open(input_path)
    total_pages = len(doc)

    crop_map: Dict[int, Tuple[Any, str]] = {}
    if isinstance(crops_list, list) and crops_list:
        for entry in crops_list:
            p_num = int(entry.get("page", 1))
            if not (1 <= p_num <= total_pages):
                doc.close()
                raise ValueError(f"Crop page {p_num} out of range (1..{total_pages}).")
            crop_map[p_num - 1] = (entry.get("box") or entry.get("rect"), entry.get("unit", unit))
    elif default_box is not None:
        for p_idx in parse_page_spec(pages_spec, total_pages):
            crop_map[p_idx] = (default_box, unit)
    else:
        doc.close()
        raise ValueError("'box' or 'crops' is required for crop.")

    for p_idx, (box_val, box_unit) in crop_map.items():
        page = doc[p_idx]
        vis_rect = resolve_rect(box_val, page.rect, unit=box_unit)
        # Convert visual top-left rect into unrotated mediabox coordinates if page is rotated
        if page.rotation != 0:
            target_rect = vis_rect * page.derotation_matrix
        else:
            dx, dy = page.cropbox.x0, page.cropbox.y0
            target_rect = fitz.Rect(
                vis_rect.x0 + dx,
                vis_rect.y0 + dy,
                vis_rect.x1 + dx,
                vis_rect.y1 + dy,
            )
        target_rect = target_rect & page.mediabox
        if target_rect.is_empty:
            doc.close()
            raise ValueError(f"Crop box on page {p_idx + 1} falls outside page bounds.")
        page.set_cropbox(target_rect)

    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": total_pages,
        "notes": f"Cropped {len(crop_map)} page(s) using {unit} coordinates.",
    }


def _grid_origin(position: str, page_w: float, page_h: float, item_w: float, item_h: float, margin: float = 28.0) -> Tuple[float, float]:
    pos = (position or "center").strip().lower().replace("_", "-")
    if pos == "center":
        pos = "middle-center"

    # Horizontal
    if "left" in pos:
        x = margin
    elif "right" in pos:
        x = max(margin, page_w - item_w - margin)
    else:
        x = (page_w - item_w) / 2.0

    # Vertical
    if "top" in pos:
        y = margin
    elif "bottom" in pos:
        y = max(margin, page_h - item_h - margin)
    else:
        y = (page_h - item_h) / 2.0

    return x, y


def watermark_pdf(
    input_paths: List[str],
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    pdf_path = input_paths[0]
    w_type = (opts.get("type") or "text").strip().lower()
    position = (opts.get("position") or "center").strip().lower()
    opacity = max(0.05, min(1.0, float(opts.get("opacity", 0.35))))
    layer = (opts.get("layer") or "over").strip().lower()
    overlay = layer != "under"
    pages_spec = opts.get("pages", "all")

    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    target_pages = parse_page_spec(pages_spec, total_pages)

    if w_type == "image":
        img_bytes: Optional[bytes] = None
        if len(input_paths) > 1:
            with open(input_paths[1], "rb") as f:
                img_bytes = f.read()
        elif opts.get("image_base64"):
            b64 = str(opts["image_base64"])
            if "," in b64:
                b64 = b64.split(",", 1)[1]
            img_bytes = base64.b64decode(b64)
        if not img_bytes:
            doc.close()
            raise ValueError("Image watermark requires an image file or 'image_base64'.")

        rotation = float(opts.get("rotation", 0))
        scale = max(0.05, min(1.0, float(opts.get("scale", 0.35))))
        pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGBA")
        if opacity < 1.0:
            r, g, b, a = pil_img.split()
            a = a.point(lambda p: int(p * opacity))
            pil_img = Image.merge("RGBA", (r, g, b, a))
        if rotation % 360 != 0:
            pil_img = pil_img.rotate(rotation, expand=True, resample=Image.Resampling.BICUBIC)
        buf = io.BytesIO()
        pil_img.save(buf, format="PNG")
        wm_png = buf.getvalue()
        iw, ih = pil_img.size

        for p_idx in target_pages:
            page = doc[p_idx]
            pw, ph = page.rect.width, page.rect.height
            target_w = pw * scale
            target_h = target_w * (ih / max(iw, 1))
            if target_h > ph * 0.9:
                target_h = ph * 0.9
                target_w = target_h * (iw / max(ih, 1))
            x, y = _grid_origin(position, pw, ph, target_w, target_h)
            rect = fitz.Rect(x, y, x + target_w, y + target_h)
            page.insert_image(rect, stream=wm_png, overlay=overlay)
    else:
        text = str(opts.get("text") or "CONFIDENTIAL")
        font_size = max(6.0, float(opts.get("font_size", 48)))
        rotation = float(opts.get("rotation", 45))
        color = _parse_color(opts.get("color"), default=(0.5, 0.5, 0.5))
        font = fitz.Font("helv")
        text_width = font.text_length(text, fontsize=font_size)
        text_height = font_size * 1.2

        for p_idx in target_pages:
            page = doc[p_idx]
            pw, ph = page.rect.width, page.rect.height

            if position == "tile":
                step_x = max(text_width + 60, pw / 3.0)
                step_y = max(text_height + 80, ph / 4.0)
                tw = fitz.TextWriter(page.rect)
                y_cur = step_y * 0.5
                while y_cur < ph:
                    x_cur = step_x * 0.3
                    while x_cur < pw:
                        tw.append((x_cur, y_cur), text, font=font, fontsize=font_size)
                        x_cur += step_x
                    y_cur += step_y
                pivot = fitz.Point(pw / 2.0, ph / 2.0)
                tw.write_text(
                    page,
                    color=color,
                    opacity=opacity,
                    morph=(pivot, fitz.Matrix(rotation)) if rotation % 360 != 0 else None,
                    overlay=overlay,
                )
            else:
                x, y = _grid_origin(position, pw, ph, text_width, text_height)
                baseline_y = y + font_size * 0.85
                tw = fitz.TextWriter(page.rect)
                tw.append((x, baseline_y), text, font=font, fontsize=font_size)
                pivot = fitz.Point(x + text_width / 2.0, y + text_height / 2.0)
                tw.write_text(
                    page,
                    color=color,
                    opacity=opacity,
                    morph=(pivot, fitz.Matrix(rotation)) if rotation % 360 != 0 else None,
                    overlay=overlay,
                )

    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": total_pages,
        "notes": f"Applied {w_type} watermark to {len(target_pages)} page(s).",
    }


def add_page_numbers(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    position = (opts.get("position") or "bottom-center").strip().lower().replace("_", "-")
    template = str(opts.get("template") or opts.get("format") or "{n}")
    start_number = int(opts.get("start_number", 1))
    from_page = max(1, int(opts.get("from_page") or opts.get("start_page") or 1))
    font_size = max(6.0, float(opts.get("font_size", 11)))
    margin = float(opts.get("margin", 24))
    color = _parse_color(opts.get("color"), default=(0.2, 0.2, 0.2))

    doc = fitz.open(input_path)
    total_pages = len(doc)
    font = fitz.Font("helv")
    numbered = 0

    for idx in range(from_page - 1, total_pages):
        page = doc[idx]
        n = start_number + (idx - (from_page - 1))
        label = (
            template.replace("{n}", str(n))
            .replace("{page}", str(n))
            .replace("{total}", str(total_pages))
            .replace("{pages}", str(total_pages))
        )
        tw_len = font.text_length(label, fontsize=font_size)
        pw, ph = page.rect.width, page.rect.height

        if "left" in position:
            x = margin
        elif "right" in position:
            x = max(margin, pw - tw_len - margin)
        else:
            x = (pw - tw_len) / 2.0

        if "top" in position:
            y = margin + font_size
        else:
            y = max(margin, ph - margin)

        tw = fitz.TextWriter(page.rect)
        tw.append((x, y), label, font=font, fontsize=font_size)
        tw.write_text(page, color=color, overlay=True)
        numbered += 1

    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": total_pages,
        "notes": f"Added page numbers to {numbered} page(s) at {position}.",
    }


def _render_signature_text_png(text: str) -> bytes:
    img = Image.new("RGBA", (600, 180), (255, 255, 255, 0))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=64)
    except TypeError:
        font = ImageFont.load_default()
    draw.text((24, 48), text, fill=(15, 35, 95, 255), font=font)
    bbox = img.getbbox()
    if bbox:
        pad = 12
        crop_box = (
            max(0, bbox[0] - pad),
            max(0, bbox[1] - pad),
            min(img.width, bbox[2] + pad),
            min(img.height, bbox[3] + pad),
        )
        img = img.crop(crop_box)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def sign_pdf(
    input_paths: List[str],
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    pdf_path = input_paths[0]

    sig_bytes: Optional[bytes] = None
    if len(input_paths) > 1:
        with open(input_paths[1], "rb") as f:
            sig_bytes = f.read()
    elif opts.get("image_base64") or opts.get("signature_png_base64"):
        b64 = str(opts.get("image_base64") or opts.get("signature_png_base64"))
        if "," in b64:
            b64 = b64.split(",", 1)[1]
        sig_bytes = base64.b64decode(b64)
    elif opts.get("signature_text"):
        sig_bytes = _render_signature_text_png(str(opts["signature_text"]))

    if not sig_bytes:
        raise ValueError("Signature requires an uploaded image file, 'image_base64', or 'signature_text'.")

    unit = opts.get("unit", "normalized")
    placements = opts.get("placements")
    if not placements:
        placements = [
            {
                "page": int(opts.get("page", 1)),
                "box": opts.get("box") or opts.get("rect") or [0.65, 0.80, 0.90, 0.90],
                "unit": unit,
            }
        ]

    doc = fitz.open(pdf_path)
    total_pages = len(doc)

    for pl in placements:
        p_num = int(pl.get("page", 1))
        if not (1 <= p_num <= total_pages):
            doc.close()
            raise ValueError(f"Signature page {p_num} out of range (1..{total_pages}).")
        page = doc[p_num - 1]
        rect = resolve_rect(
            pl.get("box") or pl.get("rect") or [0.65, 0.80, 0.90, 0.90],
            page.rect,
            unit=pl.get("unit", unit),
        )
        page.insert_image(rect, stream=sig_bytes, keep_proportion=True, overlay=True)

    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": total_pages,
        "notes": f"Placed signature on {len(placements)} location(s).",
    }


def images_to_pdf(
    input_paths: List[str],
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if not input_paths:
        raise ValueError("At least one image file is required.")
    opts = options or {}
    page_size = (opts.get("page_size") or "fit").strip().lower()
    orientation = (opts.get("orientation") or "auto").strip().lower()

    margin_opt = opts.get("margin", 0)
    margin_presets = {"none": 0.0, "small": 20.0, "normal": 36.0, "large": 54.0}
    if isinstance(margin_opt, str):
        margin = margin_presets.get(margin_opt.strip().lower(), 0.0)
    else:
        margin = max(0.0, float(margin_opt))

    std_sizes = {
        "a4": (595.28, 841.89),
        "letter": (612.0, 792.0),
    }

    doc = fitz.open()
    for img_path in input_paths:
        with Image.open(img_path) as im:
            # Normalize EXIF orientation and RGB/RGBA for clean PDF embedding
            if im.mode in ("P", "LA", "PA"):
                im = im.convert("RGBA")
            elif im.mode not in ("RGB", "RGBA", "L"):
                im = im.convert("RGB")
            iw, ih = im.size
            buf = io.BytesIO()
            im.save(buf, format="PNG")
            png_bytes = buf.getvalue()

        if page_size in std_sizes:
            pw, ph = std_sizes[page_size]
            if orientation == "landscape" or (orientation == "auto" and iw > ih):
                pw, ph = max(pw, ph), min(pw, ph)
            elif orientation == "portrait":
                pw, ph = min(pw, ph), max(pw, ph)
        else:
            pw, ph = float(iw) + 2 * margin, float(ih) + 2 * margin

        page = doc.new_page(width=pw, height=ph)
        avail = fitz.Rect(margin, margin, max(margin + 1, pw - margin), max(margin + 1, ph - margin))
        page.insert_image(avail, stream=png_bytes, keep_proportion=True)

    page_count = len(doc)
    doc.save(output_path, garbage=4, deflate=True)
    doc.close()
    return {
        "pages": page_count,
        "notes": f"Converted {len(input_paths)} image(s) to {page_count}-page PDF ({page_size}).",
    }


def pdf_to_images(input_path: str, output_dir: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    fmt = (opts.get("format") or "png").strip().lower()
    if fmt == "jpg":
        fmt = "jpeg"
    if fmt not in ("png", "jpeg"):
        raise ValueError("Image format must be 'png' or 'jpeg'.")
    dpi = max(36, min(600, int(opts.get("dpi", 150))))
    quality = max(1, min(100, int(opts.get("quality", 90))))
    pages_spec = opts.get("pages", "all")

    doc = fitz.open(input_path)
    total_pages = len(doc)
    indices = parse_page_spec(pages_spec, total_pages)
    stem = Path(input_path).stem
    ext = "jpg" if fmt == "jpeg" else "png"

    zip_path = os.path.join(output_dir, f"{stem}_images.zip")
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p_idx in indices:
            pix = doc[p_idx].get_pixmap(dpi=dpi, alpha=False)
            im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            buf = io.BytesIO()
            if fmt == "jpeg":
                im.save(buf, format="JPEG", quality=quality, optimize=True)
            else:
                im.save(buf, format="PNG", optimize=True)
            zf.writestr(f"{stem}_page_{p_idx + 1:03d}.{ext}", buf.getvalue())

    doc.close()
    return {
        "output_path": zip_path,
        "filename": os.path.basename(zip_path),
        "content_type": "application/zip",
        "pages": len(indices),
        "notes": f"Rendered {len(indices)} page(s) as {fmt.upper()} at {dpi} DPI.",
    }


def redact_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    unit = opts.get("unit", "normalized")
    fill_color = _parse_color(opts.get("fill_color"), default=(0.0, 0.0, 0.0))
    scrub_metadata = bool(opts.get("scrub_metadata", True))
    case_sensitive = bool(opts.get("case_sensitive", False))

    redactions = opts.get("redactions") or opts.get("boxes") or []
    if not redactions and opts.get("box") is not None:
        redactions = [{"page": int(opts.get("page", 1)), "box": opts["box"], "unit": unit}]

    raw_keywords = opts.get("keywords") or []
    if isinstance(raw_keywords, str):
        keywords = [k.strip() for k in raw_keywords.replace("\n", ",").split(",") if k.strip()]
    else:
        keywords = [str(k).strip() for k in raw_keywords if str(k).strip()]

    if not redactions and not keywords:
        raise ValueError("Provide 'redactions' coordinate boxes and/or 'keywords' to redact.")

    doc = fitz.open(input_path)
    total_pages = len(doc)
    annot_count = 0

    # Coordinate redactions
    for entry in redactions:
        if isinstance(entry, dict):
            p_num = int(entry.get("page", 1))
            box_val = entry.get("box") or entry.get("rect")
            entry_unit = entry.get("unit", unit)
        else:
            p_num = int(opts.get("page", 1))
            box_val = entry
            entry_unit = unit

        if not (1 <= p_num <= total_pages):
            doc.close()
            raise ValueError(f"Redaction page {p_num} out of range (1..{total_pages}).")
        page = doc[p_num - 1]
        rect = resolve_rect(box_val, page.rect, unit=entry_unit)
        page.add_redact_annot(rect, fill=fill_color)
        annot_count += 1

    # Keyword search redactions
    for page in doc:
        for kw in keywords:
            matches = page.search_for(kw)
            for m_rect in matches:
                if case_sensitive:
                    extracted = page.get_text("text", clip=m_rect)
                    if kw not in extracted:
                        continue
                page.add_redact_annot(m_rect, fill=fill_color)
                annot_count += 1

        page.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_PIXELS,
            graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED,
            text=fitz.PDF_REDACT_TEXT_REMOVE,
        )

    if scrub_metadata:
        doc.set_metadata({})
        try:
            doc.del_xml_metadata()
        except Exception:
            pass

    doc.save(output_path, garbage=4, deflate=True, clean=True)
    doc.close()

    return {
        "pages": total_pages,
        "notes": (
            f"Permanently applied {annot_count} redaction(s)"
            + (" and scrubbed document metadata/XMP." if scrub_metadata else ".")
        ),
    }


def repair_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    preferred = (opts.get("mode") or "auto").strip().lower()
    bins = detect_binaries()
    stages_tried: List[str] = []

    with tempfile.TemporaryDirectory() as tmpdir:
        current_in = input_path
        repaired_tmp = os.path.join(tmpdir, "stage.pdf")

        if preferred in ("auto", "qpdf") and bins["qpdf"]["installed"]:
            stages_tried.append("qpdf")
            res = subprocess.run(
                [bins["qpdf"]["path"], current_in, repaired_tmp],
                capture_output=True,
                text=True,
                timeout=60,
            )
            if res.returncode in (0, 3) and os.path.isfile(repaired_tmp) and os.path.getsize(repaired_tmp) > 0:
                current_in = repaired_tmp

        if preferred in ("auto", "mutool") and bins["mutool"]["installed"]:
            stages_tried.append("mutool")
            mutool_out = os.path.join(tmpdir, "mutool.pdf")
            res = subprocess.run(
                [bins["mutool"]["path"], "clean", "-ggg", "-d", "-z", current_in, mutool_out],
                capture_output=True,
                text=True,
                timeout=60,
            )
            if res.returncode == 0 and os.path.isfile(mutool_out) and os.path.getsize(mutool_out) > 0:
                current_in = mutool_out

        if preferred == "gs" and bins["gs"]["installed"]:
            stages_tried.append("gs")
            gs_out = os.path.join(tmpdir, "gs.pdf")
            res = subprocess.run(
                [
                    bins["gs"]["path"],
                    "-dNOPAUSE",
                    "-dBATCH",
                    "-sDEVICE=pdfwrite",
                    f"-sOutputFile={gs_out}",
                    current_in,
                ],
                capture_output=True,
                text=True,
                timeout=90,
            )
            if res.returncode == 0 and os.path.isfile(gs_out) and os.path.getsize(gs_out) > 0:
                current_in = gs_out

        stages_tried.append("pymupdf")
        try:
            doc = fitz.open(current_in)
            page_count = len(doc)
            doc.save(output_path, garbage=4, clean=True, deflate=True)
            doc.close()
        except Exception:
            # Fallback: try Ghostscript if installed and not yet run
            if bins["gs"]["installed"] and "gs" not in stages_tried:
                stages_tried.append("gs_fallback")
                gs_out = os.path.join(tmpdir, "gs_fb.pdf")
                subprocess.run(
                    [
                        bins["gs"]["path"],
                        "-dNOPAUSE",
                        "-dBATCH",
                        "-sDEVICE=pdfwrite",
                        f"-sOutputFile={gs_out}",
                        input_path,
                    ],
                    capture_output=True,
                    text=True,
                    timeout=90,
                    check=True,
                )
                doc = fitz.open(gs_out)
                page_count = len(doc)
                doc.save(output_path, garbage=4, clean=True, deflate=True)
                doc.close()
            else:
                raise

    return {
        "pages": page_count,
        "notes": f"Repaired PDF ({page_count} pages) via stages: {', '.join(stages_tried)}.",
    }


def render_preview(pdf_bytes: bytes, dpi: int = 100) -> Dict[str, Any]:
    dpi = max(36, min(300, int(dpi)))
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    pages_out = []
    for idx in range(len(doc)):
        page = doc[idx]
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        png_b64 = base64.b64encode(pix.tobytes("png")).decode("ascii")
        pages_out.append(
            {
                "page": idx + 1,
                "width_pt": round(float(page.rect.width), 2),
                "height_pt": round(float(page.rect.height), 2),
                "image_base64": png_b64,
            }
        )
    page_count = len(doc)
    doc.close()
    return {"page_count": page_count, "pages": pages_out}


def _pil_to_b64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def compare_pdfs_data(bytes_a: bytes, bytes_b: bytes, dpi: int = 100) -> Dict[str, Any]:
    dpi = max(36, min(200, int(dpi)))
    doc_a = fitz.open(stream=bytes_a, filetype="pdf")
    doc_b = fitz.open(stream=bytes_b, filetype="pdf")

    count_a = len(doc_a)
    count_b = len(doc_b)
    max_pages = max(count_a, count_b)

    text_diffs = []
    visual_diffs = []
    all_identical = count_a == count_b

    for idx in range(max_pages):
        page_num = idx + 1
        page_a = doc_a[idx] if idx < count_a else None
        page_b = doc_b[idx] if idx < count_b else None

        text_a = page_a.get_text("text") if page_a is not None else ""
        text_b = page_b.get_text("text") if page_b is not None else ""

        lines_a = text_a.splitlines()
        lines_b = text_b.splitlines()
        unified = "\n".join(
            difflib.unified_diff(
                lines_a,
                lines_b,
                fromfile=f"a_page_{page_num}",
                tofile=f"b_page_{page_num}",
                lineterm="",
            )
        )

        words_a = text_a.split()
        words_b = text_b.split()
        sm = difflib.SequenceMatcher(None, words_a, words_b)
        changes = []
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag != "equal":
                all_identical = False
            changes.append(
                {
                    "type": tag,
                    "text_a": " ".join(words_a[i1:i2]),
                    "text_b": " ".join(words_b[j1:j2]),
                }
            )

        text_diffs.append(
            {
                "page": page_num,
                "changes": changes,
                "unified_diff": unified,
            }
        )

        # Render images and compute visual pixel overlay
        if page_a is not None:
            pix_a = page_a.get_pixmap(dpi=dpi, alpha=False)
            img_a = Image.frombytes("RGB", [pix_a.width, pix_a.height], pix_a.samples)
        else:
            img_a = None

        if page_b is not None:
            pix_b = page_b.get_pixmap(dpi=dpi, alpha=False)
            img_b = Image.frombytes("RGB", [pix_b.width, pix_b.height], pix_b.samples)
        else:
            img_b = None

        if img_a is None and img_b is not None:
            img_a = Image.new("RGB", img_b.size, (255, 255, 255))
        elif img_b is None and img_a is not None:
            img_b = Image.new("RGB", img_a.size, (255, 255, 255))
        elif img_a is None and img_b is None:
            img_a = Image.new("RGB", (100, 100), (255, 255, 255))
            img_b = Image.new("RGB", (100, 100), (255, 255, 255))

        assert img_a is not None and img_b is not None
        target_w = max(img_a.width, img_b.width)
        target_h = max(img_a.height, img_b.height)

        if img_a.size != (target_w, target_h):
            padded_a = Image.new("RGB", (target_w, target_h), (255, 255, 255))
            padded_a.paste(img_a, (0, 0))
            img_a = padded_a
        if img_b.size != (target_w, target_h):
            padded_b = Image.new("RGB", (target_w, target_h), (255, 255, 255))
            padded_b.paste(img_b, (0, 0))
            img_b = padded_b

        diff = ImageChops.difference(img_a, img_b)
        gray_diff = diff.convert("L")
        # Threshold minor antialiasing noise slightly (>10)
        mask = gray_diff.point(lambda v: 255 if v > 10 else 0)
        hist = mask.histogram()
        changed_pixels = hist[255] if len(hist) > 255 else 0
        total_pixels = max(1, target_w * target_h)
        diff_percent = round((changed_pixels / total_pixels) * 100.0, 4)
        if diff_percent > 0.0:
            all_identical = False

        # Overlay: faded base image A with bright red highlight where pixels differ
        faded = Image.blend(img_a, Image.new("RGB", (target_w, target_h), (255, 255, 255)), 0.35)
        red_layer = Image.new("RGB", (target_w, target_h), (235, 35, 65))
        overlay = Image.composite(red_layer, faded, mask)

        visual_diffs.append(
            {
                "page": page_num,
                "diff_percent": diff_percent,
                "image_a_base64": _pil_to_b64(img_a),
                "image_b_base64": _pil_to_b64(img_b),
                "diff_overlay_base64": _pil_to_b64(overlay),
            }
        )

    doc_a.close()
    doc_b.close()

    return {
        "page_count_a": count_a,
        "page_count_b": count_b,
        "identical": all_identical,
        "text_diff": text_diffs,
        "page_diffs_base64": visual_diffs,
    }


def compare_pdfs_report_job(
    path_a: str,
    path_b: str,
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    dpi = int(opts.get("dpi", 100))
    with open(path_a, "rb") as fa, open(path_b, "rb") as fb:
        data = compare_pdfs_data(fa.read(), fb.read(), dpi=dpi)

    report = fitz.open()
    for vis in data["page_diffs_base64"]:
        overlay_bytes = base64.b64decode(vis["diff_overlay_base64"])
        with Image.open(io.BytesIO(overlay_bytes)) as im:
            w, h = im.size
        page = report.new_page(width=float(w), height=float(h))
        page.insert_image(page.rect, stream=overlay_bytes)

    if len(report) == 0:
        report.new_page(width=595, height=842)

    pages = len(report)
    report.save(output_path, garbage=4, deflate=True)
    report.close()

    return {
        "pages": pages,
        "notes": (
            f"Compared {data['page_count_a']} vs {data['page_count_b']} pages; "
            f"identical={data['identical']}."
        ),
    }
