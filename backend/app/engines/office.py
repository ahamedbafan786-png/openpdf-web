from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

import pymupdf as fitz  # PyMuPDF
import openpyxl
import pdfplumber
from pdf2docx import Converter
from pptx import Presentation
from pptx.util import Inches

from app.config import detect_binaries


def office_to_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    bins = detect_binaries()
    soffice_path = bins["soffice"]["path"]
    if not soffice_path:
        raise RuntimeError("LibreOffice ('soffice') is not installed on this host.")

    with tempfile.TemporaryDirectory() as tmpdir:
        profile_dir = os.path.join(tmpdir, "lo_profile")
        out_dir = os.path.join(tmpdir, "out")
        os.makedirs(profile_dir, exist_ok=True)
        os.makedirs(out_dir, exist_ok=True)
        profile_uri = Path(profile_dir).resolve().as_uri()

        cmd = [
            soffice_path,
            "--headless",
            "--norestore",
            "--nolockcheck",
            f"-env:UserInstallation={profile_uri}",
            "--convert-to",
            "pdf",
            "--outdir",
            out_dir,
            input_path,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        if res.returncode != 0:
            raise RuntimeError(f"LibreOffice conversion failed: {res.stderr or res.stdout}")

        pdfs = list(Path(out_dir).glob("*.pdf"))
        if not pdfs:
            raise RuntimeError("LibreOffice did not produce a PDF output file.")
        shutil.move(str(pdfs[0]), output_path)

    doc = fitz.open(output_path)
    pages = len(doc)
    doc.close()
    return {
        "pages": pages,
        "notes": f"Converted via LibreOffice Headless ({pages} pages).",
    }


def pdf_to_word(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    start_page = opts.get("start_page")
    end_page = opts.get("end_page")

    doc = fitz.open(input_path)
    total_pages = len(doc)
    doc.close()

    start_idx = max(0, int(start_page) - 1) if start_page is not None else 0
    end_idx = min(total_pages, int(end_page)) if end_page is not None else None

    cv = Converter(input_path)
    try:
        cv.convert(output_path, start=start_idx, end=end_idx)
    finally:
        cv.close()

    return {
        "pages": total_pages,
        "notes": f"Converted {total_pages} PDF page(s) to DOCX via pdf2docx.",
    }


def pdf_to_excel(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    merge_sheets = bool(opts.get("merge_sheets", False))
    extract_text_fallback = bool(opts.get("extract_text_fallback", True))

    wb = openpyxl.Workbook()
    # Remove default sheet later if we add sheets
    default_ws = wb.active
    sheets_created = 0
    tables_found = 0

    merged_ws = None
    if merge_sheets:
        merged_ws = wb.create_sheet(title="Extracted_Data")
        sheets_created += 1

    with pdfplumber.open(input_path) as pdf:
        total_pages = len(pdf.pages)
        for page_idx, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables() or []
            if tables:
                for t_idx, table in enumerate(tables, start=1):
                    tables_found += 1
                    if merge_sheets and merged_ws is not None:
                        merged_ws.append([f"--- Page {page_idx}, Table {t_idx} ---"])
                        for row in table:
                            merged_ws.append([cell if cell is not None else "" for cell in row])
                        merged_ws.append([])
                    else:
                        title = f"Page_{page_idx}_T{t_idx}"[:31]
                        ws = wb.create_sheet(title=title)
                        sheets_created += 1
                        for row in table:
                            ws.append([cell if cell is not None else "" for cell in row])
            elif extract_text_fallback:
                text = page.extract_text() or ""
                lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
                if lines:
                    if merge_sheets and merged_ws is not None:
                        merged_ws.append([f"--- Page {page_idx} Text ---"])
                        for ln in lines:
                            merged_ws.append([ln])
                        merged_ws.append([])
                    else:
                        title = f"Page_{page_idx}_Text"[:31]
                        ws = wb.create_sheet(title=title)
                        sheets_created += 1
                        for ln in lines:
                            ws.append([ln])

    if sheets_created > 0:
        wb.remove(default_ws)
    else:
        default_ws.title = "Empty"
        default_ws.append(["No tables or extractable text found in PDF."])

    wb.save(output_path)
    return {
        "pages": total_pages,
        "notes": f"Extracted {tables_found} table(s) across {total_pages} page(s) into XLSX.",
    }


def pdf_to_ppt(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    dpi = max(72, min(300, int(opts.get("dpi", 150))))

    doc = fitz.open(input_path)
    total_pages = len(doc)
    prs = Presentation()
    blank_layout = prs.slide_layouts[6]

    if total_pages > 0:
        first_rect = doc[0].rect
        # Set slide dimensions to match first page aspect ratio (capped reasonably in inches)
        w_in = max(1.0, first_rect.width / 72.0)
        h_in = max(1.0, first_rect.height / 72.0)
        prs.slide_width = Inches(w_in)
        prs.slide_height = Inches(h_in)

    with tempfile.TemporaryDirectory() as tmpdir:
        for idx in range(total_pages):
            page = doc[idx]
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            img_path = os.path.join(tmpdir, f"slide_{idx + 1}.png")
            pix.save(img_path)

            slide = prs.slides.add_slide(blank_layout)
            slide.shapes.add_picture(
                img_path,
                0,
                0,
                width=prs.slide_width,
                height=prs.slide_height,
            )

    doc.close()
    prs.save(output_path)
    return {
        "pages": total_pages,
        "notes": f"Created PPTX with {total_pages} slide(s) rendered at {dpi} DPI.",
    }


def html_to_pdf(
    input_paths: List[str],
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    url = opts.get("url")
    html_content = opts.get("html_content") or opts.get("html")

    if not url and not html_content:
        if input_paths:
            with open(input_paths[0], "r", encoding="utf-8", errors="replace") as f:
                html_content = f.read()
        else:
            raise ValueError("Provide an HTML file, 'url', or 'html_content' in options.")

    bins = detect_binaries()
    chromium_path = bins["chromium"]["path"]
    if not chromium_path:
        raise RuntimeError("Headless Chromium is not installed on this host.")

    page_format = str(opts.get("page_size") or opts.get("format") or "A4")
    landscape = bool(opts.get("landscape", False))
    print_background = bool(opts.get("print_background", True))
    margin_opt = opts.get("margin", "10mm")
    if isinstance(margin_opt, dict):
        margin = margin_opt
    else:
        m_str = str(margin_opt)
        margin = {"top": m_str, "bottom": m_str, "left": m_str, "right": m_str}

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        # Fallback: invoke host Chromium/Chrome/Edge directly with --headless --print-to-pdf
        abs_out = str(Path(output_path).resolve())
        orient_css = "landscape" if landscape else "portrait"
        m_top = margin.get("top", "10mm")
        m_right = margin.get("right", "10mm")
        m_bottom = margin.get("bottom", "10mm")
        m_left = margin.get("left", "10mm")
        page_css = (
            f"<style>@page {{ size: {page_format} {orient_css}; "
            f"margin: {m_top} {m_right} {m_bottom} {m_left}; }}</style>"
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            if url:
                target = str(url)
            else:
                raw_html = str(html_content)
                if "</head>" in raw_html.lower():
                    idx_h = raw_html.lower().index("</head>")
                    styled_html = raw_html[:idx_h] + page_css + raw_html[idx_h:]
                else:
                    styled_html = page_css + raw_html
                html_file = Path(tmpdir) / "input.html"
                html_file.write_text(styled_html, encoding="utf-8")
                target = html_file.resolve().as_uri()
            cmd = [
                chromium_path,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--no-pdf-header-footer",
                f"--print-to-pdf={abs_out}",
                target,
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
            if res.returncode != 0 or not os.path.isfile(abs_out) or os.path.getsize(abs_out) == 0:
                cmd[1] = "--headless"
                res2 = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
                if res2.returncode != 0 or not os.path.isfile(abs_out) or os.path.getsize(abs_out) == 0:
                    raise RuntimeError(f"Chromium PDF render failed: {res2.stderr or res.stderr}")
    else:
        with sync_playwright() as p:
            launch_kwargs: Dict[str, Any] = {"headless": True}
            if chromium_path:
                launch_kwargs["executable_path"] = chromium_path
            browser = p.chromium.launch(**launch_kwargs)
            try:
                page = browser.new_page()
                if url:
                    page.goto(str(url), wait_until="networkidle", timeout=45000)
                else:
                    page.set_content(str(html_content), wait_until="load", timeout=30000)
                page.pdf(
                    path=output_path,
                    format=page_format,
                    landscape=landscape,
                    print_background=print_background,
                    margin=margin,
                )
            finally:
                browser.close()

    doc = fitz.open(output_path)
    pages = len(doc)
    doc.close()
    return {
        "pages": pages,
        "notes": f"Rendered HTML to {pages}-page PDF via headless Chromium.",
    }


def pdf_to_pdfa(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    conformance = str(opts.get("conformance") or opts.get("level") or "2b").strip().lower()
    pdfa_map = {"1b": "1", "2b": "2", "3b": "3", "1": "1", "2": "2", "3": "3"}
    if conformance not in pdfa_map:
        raise ValueError("PDF/A conformance must be '1b', '2b', or '3b'.")
    pdfa_level = pdfa_map[conformance]

    bins = detect_binaries()
    gs_path = bins["gs"]["path"]
    if not gs_path:
        raise RuntimeError("Ghostscript ('gs' / 'gswin64c') is not installed on this host.")

    cmd = [
        gs_path,
        f"-dPDFA={pdfa_level}",
        "-dBATCH",
        "-dNOPAUSE",
        "-dNOOUTERSAVE",
        "-sColorConversionStrategy=RGB",
        "-sDEVICE=pdfwrite",
        "-dPDFACompatibilityPolicy=1",
        f"-sOutputFile={output_path}",
        input_path,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if res.returncode != 0 or not os.path.isfile(output_path):
        raise RuntimeError(f"Ghostscript PDF/A conversion failed: {res.stderr or res.stdout}")

    doc = fitz.open(output_path)
    pages = len(doc)
    doc.close()
    return {
        "pages": pages,
        "notes": f"Converted to PDF/A-{pdfa_level}b via Ghostscript.",
    }


def ocr_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    bins = detect_binaries()
    missing = []
    if not bins["tesseract"]["installed"]:
        missing.append("tesseract")
    if not bins["gs"]["installed"]:
        missing.append("ghostscript")
    if missing:
        raise RuntimeError(f"OCR requires missing host dependencies: {', '.join(missing)}.")

    language = str(opts.get("language") or "eng")
    deskew = bool(opts.get("deskew", True))
    clean = bool(opts.get("clean", True))
    force_ocr = bool(opts.get("force_ocr", False))
    redo_ocr = bool(opts.get("redo_ocr", False))
    skip_text = bool(opts.get("skip_text", True))

    cmd = [
        sys.executable,
        "-m",
        "ocrmypdf",
        "--language",
        language,
    ]
    if deskew:
        cmd.append("--deskew")
    if clean:
        cmd.append("--clean")
    if force_ocr:
        cmd.append("--force-ocr")
    elif redo_ocr:
        cmd.append("--redo-ocr")
    elif skip_text:
        cmd.append("--skip-text")

    cmd.extend([input_path, output_path])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if res.returncode != 0 or not os.path.isfile(output_path):
        raise RuntimeError(f"OCRmyPDF failed: {res.stderr or res.stdout}")

    doc = fitz.open(output_path)
    pages = len(doc)
    doc.close()
    return {
        "pages": pages,
        "notes": f"Applied OCR ({language}) to {pages} page(s) via OCRmyPDF + Tesseract.",
    }
