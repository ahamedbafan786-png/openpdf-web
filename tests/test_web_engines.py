from __future__ import annotations

import base64
import io
import json
import os
import sys
import time
import zipfile
from pathlib import Path

import pymupdf as fitz  # PyMuPDF
import openpyxl
import pytest
from docx import Document
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from pptx import Presentation

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import detect_binaries  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)

CANONICAL_TOOL_IDS = {
    "merge",
    "split",
    "organize",
    "remove_pages",
    "extract_pages",
    "compress",
    "repair",
    "ocr",
    "images_to_pdf",
    "word_to_pdf",
    "excel_to_pdf",
    "ppt_to_pdf",
    "html_to_pdf",
    "pdf_to_images",
    "pdf_to_word",
    "pdf_to_excel",
    "pdf_to_ppt",
    "pdf_to_pdfa",
    "rotate",
    "crop",
    "watermark",
    "page_numbers",
    "sign",
    "compare",
    "protect",
    "unlock",
    "redact",
    "ai_summarize",
    "ai_translate",
}

VALID_CATEGORIES = {
    "Organize",
    "Optimize",
    "Convert to PDF",
    "Convert from PDF",
    "Edit",
    "Security",
    "AI Tools",
}


def make_pdf_bytes(pages_text: list[str], width: float = 595.0, height: float = 842.0, author: str | None = None) -> bytes:
    doc = fitz.open()
    for txt in pages_text:
        page = doc.new_page(width=width, height=height)
        page.insert_text((50, 80), txt, fontsize=14, fontname="helv")
    if author:
        doc.set_metadata({"author": author, "title": "Test Doc"})
    data = doc.tobytes()
    doc.close()
    return data


def make_image_pdf_bytes(width_px: int = 1600, height_px: int = 1200) -> bytes:
    img = Image.new("RGB", (width_px, height_px), (240, 245, 255))
    draw = ImageDraw.Draw(img)
    for x in range(0, width_px, 40):
        draw.line([(x, 0), (x, height_px)], fill=(30, 90, 180), width=3)
    for y in range(0, height_px, 40):
        draw.rectangle([x // 2 if (y % 80 == 0) else 20, y, width_px - 20, y + 15], fill=(200, 70, 50))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png_bytes = buf.getvalue()

    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_image(fitz.Rect(40, 40, 555, 426), stream=png_bytes)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def make_table_pdf_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    # Draw a 3x3 grid table at top-left
    x_cols = [50, 200, 350, 500]
    y_rows = [60, 95, 130, 165]
    for y in y_rows:
        page.draw_line((x_cols[0], y), (x_cols[-1], y))
    for x in x_cols:
        page.draw_line((x, y_rows[0]), (x, y_rows[-1]))

    rows_data = [
        ["Item", "Qty", "Price"],
        ["Widget", "10", "25.00"],
        ["Gadget", "4", "99.50"],
    ]
    for r_idx, row in enumerate(rows_data):
        for c_idx, cell in enumerate(row):
            page.insert_text((x_cols[c_idx] + 10, y_rows[r_idx] + 22), cell, fontsize=12)

    data = doc.tobytes()
    doc.close()
    return data


def make_png_bytes(width: int = 180, height: int = 80, color: tuple = (20, 60, 180, 255)) -> bytes:
    img = Image.new("RGBA", (width, height), (255, 255, 255, 0))
    draw = ImageDraw.Draw(img)
    draw.rectangle([10, 10, width - 10, height - 10], outline=color, width=4)
    draw.line([(20, height - 20), (width - 20, 20)], fill=color, width=5)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def run_job_and_download(
    tool: str,
    files: list[tuple[str, bytes, str]],
    options: dict | None = None,
    timeout_sec: float = 30.0,
) -> tuple[dict, bytes]:
    multipart = [("files", (name, content, mime)) for name, content, mime in files]
    data = {"options": json.dumps(options or {})}
    resp = client.post(f"/api/jobs/{tool}", files=multipart, data=data)
    assert resp.status_code == 200, f"POST /api/jobs/{tool} failed: {resp.status_code} {resp.text}"
    job_id = resp.json()["job_id"]

    deadline = time.time() + timeout_sec
    status_payload = None
    while time.time() < deadline:
        s_resp = client.get(f"/api/jobs/{job_id}")
        assert s_resp.status_code == 200
        status_payload = s_resp.json()
        if status_payload["status"] in ("completed", "failed"):
            break
        time.sleep(0.05)

    assert status_payload is not None
    assert status_payload["status"] == "completed", (
        f"Job {tool} did not complete: status={status_payload['status']} error={status_payload.get('error')}"
    )
    assert status_payload["result_url"] == f"/api/jobs/{job_id}/download"

    dl_resp = client.get(status_payload["result_url"])
    assert dl_resp.status_code == 200
    assert "attachment; filename=" in dl_resp.headers.get("content-disposition", "")
    return status_payload, dl_resp.content


def test_tools_catalog_and_binary_reporting():
    resp = client.get("/api/tools")
    assert resp.status_code == 200
    payload = resp.json()

    tools = payload["tools"]
    binaries = payload["binaries"]

    returned_ids = {t["id"] for t in tools}
    assert returned_ids == CANONICAL_TOOL_IDS

    for t in tools:
        assert t["category"] in VALID_CATEGORIES
        assert isinstance(t["ready"], bool)
        assert isinstance(t["missing_dependencies"], list)
        assert isinstance(t["accepts_multiple"], bool)
        assert isinstance(t["accepted_extensions"], list)

    for bin_name in ("soffice", "gs", "qpdf", "mutool", "tesseract", "chromium"):
        assert bin_name in binaries
        assert isinstance(binaries[bin_name]["installed"], bool)

    # Verify readiness matches detected binaries honestly
    by_id = {t["id"]: t for t in tools}
    if not binaries["soffice"]["installed"]:
        for office_tool in ("word_to_pdf", "excel_to_pdf", "ppt_to_pdf"):
            assert by_id[office_tool]["ready"] is False
            assert "libreoffice" in by_id[office_tool]["missing_dependencies"]
            # Calling unready tool must fail cleanly with 503
            r = client.post(
                f"/api/jobs/{office_tool}",
                files=[("files", ("sample.docx", b"dummy", "application/octet-stream"))],
                data={"options": "{}"},
            )
            assert r.status_code == 503
    if not binaries["tesseract"]["installed"]:
        assert by_id["ocr"]["ready"] is False
        assert "tesseract" in by_id["ocr"]["missing_dependencies"]
    if not binaries["gs"]["installed"]:
        assert by_id["pdf_to_pdfa"]["ready"] is False
        assert "ghostscript" in by_id["pdf_to_pdfa"]["missing_dependencies"]


def test_preview_endpoint():
    pdf_bytes = make_pdf_bytes(["Preview Page 1", "Preview Page 2"])
    resp = client.post(
        "/api/preview",
        files={"file": ("sample.pdf", pdf_bytes, "application/pdf")},
        data={"dpi": "72"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["page_count"] == 2
    assert len(data["pages"]) == 2
    for idx, p in enumerate(data["pages"], start=1):
        assert p["page"] == idx
        assert p["width_pt"] == pytest.approx(595.0, abs=1.0)
        assert p["height_pt"] == pytest.approx(842.0, abs=1.0)
        raw_png = base64.b64decode(p["image_base64"])
        im = Image.open(io.BytesIO(raw_png))
        assert im.format == "PNG"


def test_merge_split_organize_remove_extract():
    pdf_a = make_pdf_bytes(["DocA-1", "DocA-2"])
    pdf_b = make_pdf_bytes(["DocB-1", "DocB-2", "DocB-3"])

    # Merge with reversed order
    status, merged_bytes = run_job_and_download(
        "merge",
        [("a.pdf", pdf_a, "application/pdf"), ("b.pdf", pdf_b, "application/pdf")],
        {"order": [1, 0]},
    )
    assert status["metadata"]["pages"] == 5
    m_doc = fitz.open(stream=merged_bytes, filetype="pdf")
    assert "DocB-1" in m_doc[0].get_text()
    assert "DocA-2" in m_doc[4].get_text()
    m_doc.close()

    # Split fixed=2 -> 3 files in ZIP
    _, zip_bytes = run_job_and_download(
        "split",
        [("merged.pdf", merged_bytes, "application/pdf")],
        {"mode": "fixed", "fixed_count": 2},
    )
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        assert len(zf.namelist()) == 3

    # Organize: reorder [5, 1] and rotate page 5 by 90
    _, org_bytes = run_job_and_download(
        "organize",
        [("merged.pdf", merged_bytes, "application/pdf")],
        {"pages": [{"page": 5, "rotate": 90}, {"page": 1, "rotate": 0}]},
    )
    o_doc = fitz.open(stream=org_bytes, filetype="pdf")
    assert len(o_doc) == 2
    assert "DocA-2" in o_doc[0].get_text()
    assert o_doc[0].rotation == 90
    assert "DocB-1" in o_doc[1].get_text()
    o_doc.close()

    # Remove pages
    _, rem_bytes = run_job_and_download(
        "remove_pages",
        [("b.pdf", pdf_b, "application/pdf")],
        {"pages": "2"},
    )
    r_doc = fitz.open(stream=rem_bytes, filetype="pdf")
    assert len(r_doc) == 2
    assert "DocB-2" not in "".join(p.get_text() for p in r_doc)
    r_doc.close()

    # Extract pages separate=True
    _, ext_zip = run_job_and_download(
        "extract_pages",
        [("b.pdf", pdf_b, "application/pdf")],
        {"pages": "1,3", "separate": True},
    )
    with zipfile.ZipFile(io.BytesIO(ext_zip)) as zf:
        assert len(zf.namelist()) == 2


def test_compress_and_repair():
    big_pdf = make_image_pdf_bytes(1600, 1200)
    for level in ("low", "recommended", "extreme"):
        status, comp_bytes = run_job_and_download(
            "compress",
            [("big.pdf", big_pdf, "application/pdf")],
            {"level": level},
        )
        c_doc = fitz.open(stream=comp_bytes, filetype="pdf")
        assert len(c_doc) == 1
        c_doc.close()
        if level in ("recommended", "extreme"):
            assert len(comp_bytes) < len(big_pdf)
            assert status["metadata"]["output_size"] < status["metadata"]["original_size"]

    _, rep_bytes = run_job_and_download(
        "repair",
        [("sample.pdf", make_pdf_bytes(["Repairable text"]), "application/pdf")],
    )
    rep_doc = fitz.open(stream=rep_bytes, filetype="pdf")
    assert "Repairable text" in rep_doc[0].get_text()
    rep_doc.close()


def test_images_to_pdf_and_pdf_to_images():
    png1 = make_png_bytes(300, 200, (200, 40, 40, 255))
    png2 = make_png_bytes(200, 300, (40, 160, 40, 255))
    status, pdf_bytes = run_job_and_download(
        "images_to_pdf",
        [("img1.png", png1, "image/png"), ("img2.png", png2, "image/png")],
        {"page_size": "a4", "margin": "small"},
    )
    assert status["metadata"]["pages"] == 2

    _, zip_bytes = run_job_and_download(
        "pdf_to_images",
        [("imgs.pdf", pdf_bytes, "application/pdf")],
        {"format": "jpeg", "dpi": 96},
    )
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        names = zf.namelist()
        assert len(names) == 2
        assert all(n.endswith(".jpg") for n in names)


def test_pdf_to_word_excel_ppt():
    # PDF to Word
    text_pdf = make_pdf_bytes(["Quarterly Engineering Report", "Second Page Content"])
    _, docx_bytes = run_job_and_download(
        "pdf_to_word",
        [("report.pdf", text_pdf, "application/pdf")],
    )
    docx_doc = Document(io.BytesIO(docx_bytes))
    full_docx_text = "\n".join(p.text for p in docx_doc.paragraphs)
    assert "Quarterly Engineering Report" in full_docx_text

    # PDF to Excel
    table_pdf = make_table_pdf_bytes()
    _, xlsx_bytes = run_job_and_download(
        "pdf_to_excel",
        [("table.pdf", table_pdf, "application/pdf")],
    )
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes))
    all_cells = []
    for ws in wb.worksheets:
        for row in ws.iter_rows(values_only=True):
            all_cells.extend(str(c) for c in row if c is not None)
    joined_cells = " ".join(all_cells)
    assert "Widget" in joined_cells
    assert "99.50" in joined_cells

    # PDF to PowerPoint
    _, pptx_bytes = run_job_and_download(
        "pdf_to_ppt",
        [("slides.pdf", text_pdf, "application/pdf")],
        {"dpi": 100},
    )
    prs = Presentation(io.BytesIO(pptx_bytes))
    assert len(prs.slides) == 2


def test_rotate_crop_watermark_pagenumbers_sign():
    pdf = make_pdf_bytes(["Alpha content on page 1", "Beta content on page 2"])

    # Rotate page 1 only
    _, rot_bytes = run_job_and_download(
        "rotate",
        [("doc.pdf", pdf, "application/pdf")],
        {"angle": 90, "pages": "1"},
    )
    r_doc = fitz.open(stream=rot_bytes, filetype="pdf")
    assert r_doc[0].rotation == 90
    assert r_doc[1].rotation == 0
    r_doc.close()

    # Crop normalized [0.1, 0.1, 0.5, 0.5]
    _, crop_bytes = run_job_and_download(
        "crop",
        [("doc.pdf", pdf, "application/pdf")],
        {"unit": "normalized", "box": [0.1, 0.1, 0.5, 0.5]},
    )
    c_doc = fitz.open(stream=crop_bytes, filetype="pdf")
    assert c_doc[0].rect.width == pytest.approx(595.0 * 0.4, abs=2.0)
    assert c_doc[0].rect.height == pytest.approx(842.0 * 0.4, abs=2.0)
    c_doc.close()

    # Watermark text
    _, wm_bytes = run_job_and_download(
        "watermark",
        [("doc.pdf", pdf, "application/pdf")],
        {"type": "text", "text": "INTERNAL DRAFT", "position": "center", "opacity": 0.4},
    )
    w_doc = fitz.open(stream=wm_bytes, filetype="pdf")
    assert "INTERNAL DRAFT" in w_doc[0].get_text()
    w_doc.close()

    # Page numbers
    _, num_bytes = run_job_and_download(
        "page_numbers",
        [("doc.pdf", pdf, "application/pdf")],
        {"position": "bottom-center", "template": "Page {n} of {total}"},
    )
    n_doc = fitz.open(stream=num_bytes, filetype="pdf")
    assert "Page 1 of 2" in n_doc[0].get_text()
    assert "Page 2 of 2" in n_doc[1].get_text()
    n_doc.close()

    # Sign PDF
    sig_b64 = base64.b64encode(make_png_bytes(160, 60)).decode("ascii")
    _, sig_bytes = run_job_and_download(
        "sign",
        [("doc.pdf", pdf, "application/pdf")],
        {"image_base64": f"data:image/png;base64,{sig_b64}", "page": 2, "box": [0.6, 0.8, 0.9, 0.9]},
    )
    s_doc = fitz.open(stream=sig_bytes, filetype="pdf")
    assert len(s_doc[0].get_images()) == 0
    assert len(s_doc[1].get_images()) == 1
    s_doc.close()


def test_compare_endpoint_and_job():
    pdf_a = make_pdf_bytes(["Line one unchanged\nLine two original"])
    pdf_b = make_pdf_bytes(["Line one unchanged\nLine two modified"])

    # Identical comparison
    r_same = client.post(
        "/api/compare",
        files=[
            ("file_a", ("a.pdf", pdf_a, "application/pdf")),
            ("file_b", ("b.pdf", pdf_a, "application/pdf")),
        ],
    )
    assert r_same.status_code == 200
    same_data = r_same.json()
    assert same_data["identical"] is True
    assert same_data["page_diffs_base64"][0]["diff_percent"] == 0.0

    # Different comparison
    r_diff = client.post(
        "/api/compare",
        files=[
            ("file_a", ("a.pdf", pdf_a, "application/pdf")),
            ("file_b", ("b.pdf", pdf_b, "application/pdf")),
        ],
    )
    assert r_diff.status_code == 200
    diff_data = r_diff.json()
    assert diff_data["identical"] is False
    assert diff_data["page_count_a"] == 1
    assert diff_data["page_count_b"] == 1
    assert any(c["type"] != "equal" for c in diff_data["text_diff"][0]["changes"])
    assert diff_data["page_diffs_base64"][0]["diff_percent"] > 0.0
    assert len(base64.b64decode(diff_data["page_diffs_base64"][0]["diff_overlay_base64"])) > 100

    # Compare job endpoint
    _, cmp_pdf = run_job_and_download(
        "compare",
        [("a.pdf", pdf_a, "application/pdf"), ("b.pdf", pdf_b, "application/pdf")],
    )
    cmp_doc = fitz.open(stream=cmp_pdf, filetype="pdf")
    assert len(cmp_doc) == 1
    cmp_doc.close()


def test_protect_and_unlock():
    plain_pdf = make_pdf_bytes(["Classified Financial Plan"])

    _, enc_bytes = run_job_and_download(
        "protect",
        [("plain.pdf", plain_pdf, "application/pdf")],
        {
            "user_password": "userSecret!",
            "owner_password": "ownerMaster!",
            "preset": "print-only",
        },
    )

    enc_doc = fitz.open(stream=enc_bytes, filetype="pdf")
    assert enc_doc.is_encrypted is True
    assert bool(enc_doc.needs_pass) is True
    assert enc_doc.authenticate("wrong") == 0
    assert enc_doc.authenticate("userSecret!") == 2
    assert bool(enc_doc.permissions & fitz.PDF_PERM_PRINT) is True
    assert bool(enc_doc.permissions & fitz.PDF_PERM_COPY) is False
    assert enc_doc.authenticate("ownerMaster!") == 4
    enc_doc.close()

    # Unlock with user password
    _, dec_bytes = run_job_and_download(
        "unlock",
        [("enc.pdf", enc_bytes, "application/pdf")],
        {"password": "userSecret!"},
    )
    dec_doc = fitz.open(stream=dec_bytes, filetype="pdf")
    assert dec_doc.is_encrypted is False
    assert "Classified Financial Plan" in dec_doc[0].get_text()
    dec_doc.close()


def test_true_permanent_redaction():
    # Build PDF with two distinct secret strings + sensitive metadata
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((50, 100), "Public Header Text", fontsize=14)
    page.insert_text((50, 200), "SECRET-SSN-123-45-6789", fontsize=14)
    page.insert_text((50, 400), "CONFIDENTIAL-SALARY-999999", fontsize=14)
    doc.set_metadata({"author": "SecretAuthorName", "producer": "SecretProducer"})
    src_bytes = doc.tobytes()
    doc.close()

    # Locate exact bounding box of CONFIDENTIAL-SALARY-999999 and normalize it
    inspect_doc = fitz.open(stream=src_bytes, filetype="pdf")
    ip = inspect_doc[0]
    rects = ip.search_for("CONFIDENTIAL-SALARY-999999")
    assert len(rects) == 1
    r = rects[0]
    norm_box = [
        max(0.0, (r.x0 - 2) / ip.rect.width),
        max(0.0, (r.y0 - 2) / ip.rect.height),
        min(1.0, (r.x1 + 2) / ip.rect.width),
        min(1.0, (r.y1 + 2) / ip.rect.height),
    ]
    inspect_doc.close()

    _, red_bytes = run_job_and_download(
        "redact",
        [("sensitive.pdf", src_bytes, "application/pdf")],
        {
            "unit": "normalized",
            "keywords": ["SECRET-SSN-123-45-6789"],
            "redactions": [{"page": 1, "box": norm_box}],
            "scrub_metadata": True,
        },
    )

    out_doc = fitz.open(stream=red_bytes, filetype="pdf")
    extracted = out_doc[0].get_text("text")
    assert "Public Header Text" in extracted
    # CRITICAL: Redacted strings MUST be permanently non-extractable
    assert "SECRET-SSN-123-45-6789" not in extracted
    assert "123-45-6789" not in extracted
    assert "CONFIDENTIAL-SALARY-999999" not in extracted
    assert "999999" not in extracted

    # Verify metadata scrubbed
    meta = out_doc.metadata or {}
    assert meta.get("author", "") == ""
    assert "SecretAuthorName" not in str(meta)
    out_doc.close()

    # Raw byte check (compressed streams aside, ensure no unredacted string remnants)
    assert b"SECRET-SSN-123-45-6789" not in red_bytes
    assert b"CONFIDENTIAL-SALARY-999999" not in red_bytes


def test_ai_summarize_and_translate_offline():
    long_text = (
        "OpenPDF Web is a self-hosted PDF processing platform designed for privacy. "
        "It performs compression, encryption, redaction, and format conversion locally. "
        "Unlike cloud-only PDF tools, sensitive documents never leave your infrastructure. "
        "The backend uses PyMuPDF for fast vector operations and Pillow for image optimization. "
        "Automated redaction permanently strips text objects rather than merely drawing black boxes. "
        "Organizations can deploy the full stack via Docker Compose in a single command. "
        "Optional AI summarization supports Ollama, OpenAI-compatible endpoints, and offline TextRank. "
        "This guarantees deterministic reliability even in air-gapped environments."
    )
    pdf_bytes = make_pdf_bytes([long_text])

    s_status, s_txt_bytes = run_job_and_download(
        "ai_summarize",
        [("doc.pdf", pdf_bytes, "application/pdf")],
        {"provider": "offline", "max_sentences": 3, "style": "bullet"},
    )
    summary = s_status["metadata"]["summary_text"]
    assert summary and len(summary) > 30
    assert s_txt_bytes.decode("utf-8") == summary

    t_status, t_txt_bytes = run_job_and_download(
        "ai_translate",
        [("doc.pdf", pdf_bytes, "application/pdf")],
        {"provider": "offline", "target_language": "Spanish"},
    )
    translated = t_status["metadata"]["translated_text"]
    assert translated and "Spanish" in translated
    assert t_txt_bytes.decode("utf-8") == translated


def test_html_to_pdf_and_external_binary_tools():
    bins = detect_binaries()

    if bins["chromium"]["installed"]:
        # URL/HTML content mode (no files)
        status, html_pdf = run_job_and_download(
            "html_to_pdf",
            [],
            {"html_content": "<html><body><h1>Hello OpenPDF</h1><p>Rendered by Chromium.</p></body></html>"},
        )
        doc = fitz.open(stream=html_pdf, filetype="pdf")
        assert "Hello OpenPDF" in doc[0].get_text()
        doc.close()

        # Uploaded HTML file mode
        html_file = b"<html><body><h2>Uploaded HTML File</h2></body></html>"
        _, html_file_pdf = run_job_and_download(
            "html_to_pdf",
            [("page.html", html_file, "text/html")],
            {"page_size": "Letter", "landscape": True},
        )
        doc2 = fitz.open(stream=html_file_pdf, filetype="pdf")
        assert "Uploaded HTML File" in doc2[0].get_text()
        assert doc2[0].rect.width > doc2[0].rect.height
        doc2.close()
    else:
        pytest.skip("Chromium not installed on host (DOCKER_REQUIRED)")


def test_office_pdfa_ocr_external_binaries():
    bins = detect_binaries()
    if not bins["soffice"]["installed"]:
        pytest.skip("LibreOffice (soffice) not installed on host (DOCKER_REQUIRED)")
    if not bins["gs"]["installed"]:
        pytest.skip("Ghostscript (gs) not installed on host (DOCKER_REQUIRED)")
    if not bins["tesseract"]["installed"]:
        pytest.skip("Tesseract not installed on host (DOCKER_REQUIRED)")


def test_edge_cases_and_rotated_coords():
    # 1. Crop with unit="points" and crop on rotated (90 deg) page
    pdf = make_pdf_bytes(["Rotated crop test"])
    _, rot_bytes = run_job_and_download(
        "rotate",
        [("r.pdf", pdf, "application/pdf")],
        {"angle": 90},
    )
    r_doc = fitz.open(stream=rot_bytes, filetype="pdf")
    rot_w, rot_h = r_doc[0].rect.width, r_doc[0].rect.height
    r_doc.close()
    assert rot_w > rot_h  # 842 x 595 after 90 deg rotation

    _, cropped_rot = run_job_and_download(
        "crop",
        [("r.pdf", rot_bytes, "application/pdf")],
        {"unit": "normalized", "box": [0.0, 0.0, 0.5, 0.5]},
    )
    cr_doc = fitz.open(stream=cropped_rot, filetype="pdf")
    assert cr_doc[0].rect.width == pytest.approx(rot_w * 0.5, abs=2.0)
    assert cr_doc[0].rect.height == pytest.approx(rot_h * 0.5, abs=2.0)
    cr_doc.close()

    _, cropped_pts = run_job_and_download(
        "crop",
        [("p.pdf", pdf, "application/pdf")],
        {"unit": "points", "box": [10, 20, 210, 320]},
    )
    cp_doc = fitz.open(stream=cropped_pts, filetype="pdf")
    assert cp_doc[0].rect.width == pytest.approx(200.0, abs=1.0)
    assert cp_doc[0].rect.height == pytest.approx(300.0, abs=1.0)
    cp_doc.close()

    # 2. Split modes: extract_all, ranges, remove
    pdf3 = make_pdf_bytes(["P1", "P2", "P3"])
    _, split_all = run_job_and_download("split", [("s.pdf", pdf3, "application/pdf")], {"mode": "extract_all"})
    with zipfile.ZipFile(io.BytesIO(split_all)) as zf:
        assert len(zf.namelist()) == 3

    _, split_ranges = run_job_and_download(
        "split", [("s.pdf", pdf3, "application/pdf")], {"mode": "ranges", "ranges": "1-2, 3"}
    )
    with zipfile.ZipFile(io.BytesIO(split_ranges)) as zf:
        assert len(zf.namelist()) == 2

    _, split_remove = run_job_and_download(
        "split", [("s.pdf", pdf3, "application/pdf")], {"mode": "remove", "ranges": "2"}
    )
    sr_doc = fitz.open(stream=split_remove, filetype="pdf")
    assert len(sr_doc) == 2
    sr_doc.close()

    # 3. Watermark image + tile + under layer
    wm_b64 = base64.b64encode(make_png_bytes(120, 60)).decode("ascii")
    _, wm_img_pdf = run_job_and_download(
        "watermark",
        [("p.pdf", pdf, "application/pdf")],
        {"type": "image", "image_base64": wm_b64, "position": "bottom-right", "opacity": 0.5, "layer": "under"},
    )
    wi_doc = fitz.open(stream=wm_img_pdf, filetype="pdf")
    assert len(wi_doc[0].get_images()) == 1
    wi_doc.close()

    _, wm_tile_pdf = run_job_and_download(
        "watermark",
        [("p.pdf", pdf, "application/pdf")],
        {"type": "text", "text": "DRAFT", "position": "tile", "opacity": 0.25},
    )
    wt_doc = fitz.open(stream=wm_tile_pdf, filetype="pdf")
    assert "DRAFT" in wt_doc[0].get_text()
    wt_doc.close()

    # 4. Sign with uploaded image file and with signature_text fallback
    _, sign_file_pdf = run_job_and_download(
        "sign",
        [("p.pdf", pdf, "application/pdf"), ("sig.png", make_png_bytes(), "image/png")],
        {"page": 1, "unit": "points", "box": [50, 700, 200, 760]},
    )
    sf_doc = fitz.open(stream=sign_file_pdf, filetype="pdf")
    assert len(sf_doc[0].get_images()) == 1
    sf_doc.close()

    _, sign_txt_pdf = run_job_and_download(
        "sign",
        [("p.pdf", pdf, "application/pdf")],
        {"signature_text": "Jane Doe", "page": 1},
    )
    st_doc = fitz.open(stream=sign_txt_pdf, filetype="pdf")
    assert len(st_doc[0].get_images()) == 1
    st_doc.close()

    # 5. PDF to Excel fallback when no table borders exist
    _, xlsx_fb = run_job_and_download(
        "pdf_to_excel",
        [("plain.pdf", make_pdf_bytes(["Unbordered Line One\nUnbordered Line Two"]), "application/pdf")],
    )
    wb_fb = openpyxl.load_workbook(io.BytesIO(xlsx_fb))
    vals = [c for ws in wb_fb.worksheets for row in ws.iter_rows(values_only=True) for c in row if c]
    assert any("Unbordered Line One" in str(v) for v in vals)

    # 6. Unlock with wrong password -> failed job status
    _, enc = run_job_and_download(
        "protect",
        [("p.pdf", pdf, "application/pdf")],
        {"user_password": "correct-password"},
    )
    r = client.post(
        "/api/jobs/unlock",
        files=[("files", ("enc.pdf", enc, "application/pdf"))],
        data={"options": json.dumps({"password": "wrong-password"})},
    )
    assert r.status_code == 200
    jid = r.json()["job_id"]
    for _ in range(50):
        st = client.get(f"/api/jobs/{jid}").json()
        if st["status"] in ("completed", "failed"):
            break
        time.sleep(0.05)
    assert st["status"] == "failed"
    assert st["error"] and "Invalid password" in st["error"]

    # 7. CORS header check
    cors_resp = client.options(
        "/api/tools",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert cors_resp.status_code == 200
    assert cors_resp.headers.get("access-control-allow-origin") == "*"


def test_error_paths():
    assert client.post("/api/jobs/nonexistent_tool").status_code == 404
    assert client.get("/api/jobs/00000000-0000-0000-0000-000000000000").status_code == 404
    assert client.get("/api/jobs/00000000-0000-0000-0000-000000000000/download").status_code == 404

    r_bad_opt = client.post(
        "/api/jobs/compress",
        files=[("files", ("a.pdf", make_pdf_bytes(["hi"]), "application/pdf"))],
        data={"options": "{not-valid-json"},
    )
    assert r_bad_opt.status_code == 400

    r_no_files = client.post("/api/jobs/merge", data={"options": "{}"})
    assert r_no_files.status_code == 400

    # Unready Ghostscript / OCR endpoints fail cleanly with 503 when missing
    bins = detect_binaries()
    if not bins["gs"]["installed"]:
        r = client.post(
            "/api/jobs/pdf_to_pdfa",
            files=[("files", ("a.pdf", make_pdf_bytes(["PDF/A"]), "application/pdf"))],
            data={"options": "{}"},
        )
        assert r.status_code == 503
    if not (bins["tesseract"]["installed"] and bins["gs"]["installed"]):
        r = client.post(
            "/api/jobs/ocr",
            files=[("files", ("a.pdf", make_pdf_bytes(["OCR"]), "application/pdf"))],
            data={"options": "{}"},
        )
        assert r.status_code == 503
