from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"
JOBS_ROOT_DIR = BASE_DIR / "tmp_jobs"
JOBS_ROOT_DIR.mkdir(parents=True, exist_ok=True)


def _find_binary(names: List[str], windows_globs: List[str]) -> Optional[str]:
    for name in names:
        found = shutil.which(name)
        if found:
            return found

    if os.name == "nt":
        for pattern in windows_globs:
            p = Path(pattern)
            if "*" in pattern:
                parent_parts = []
                for part in p.parts:
                    if "*" in part:
                        break
                    parent_parts.append(part)
                root = Path(*parent_parts) if parent_parts else Path("C:/")
                if root.exists():
                    rel_glob = str(p.relative_to(root))
                    matches = sorted(root.glob(rel_glob), reverse=True)
                    for m in matches:
                        if m.is_file():
                            return str(m)
            else:
                if p.is_file():
                    return str(p)
    return None


def _find_playwright_chromium() -> Optional[str]:
    env_path = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")
    if env_path and Path(env_path).is_file():
        return env_path

    # Check Playwright browser cache first
    local_app_data = os.environ.get("LOCALAPPDATA")
    cache_roots = []
    if local_app_data:
        cache_roots.append(Path(local_app_data) / "ms-playwright")
    home_cache = Path.home() / ".cache" / "ms-playwright"
    cache_roots.append(home_cache)
    if os.environ.get("PLAYWRIGHT_BROWSERS_PATH"):
        cache_roots.insert(0, Path(os.environ["PLAYWRIGHT_BROWSERS_PATH"]))

    for root in cache_roots:
        if not root.exists():
            continue
        for pattern in [
            "chromium-*/chrome-win/chrome.exe",
            "chromium-*/chrome-win64/chrome.exe",
            "chromium_headless_shell-*/chrome-headless-shell-win64/chrome-headless-shell.exe",
            "chromium-*/chrome-linux/chrome",
            "chromium_headless_shell-*/chrome-linux/chrome-headless-shell",
        ]:
            matches = sorted(root.glob(pattern), reverse=True)
            for m in matches:
                if m.is_file():
                    return str(m)

    # Check system Chrome / Chromium / Edge
    return _find_binary(
        ["chromium", "chromium-browser", "google-chrome", "chrome", "msedge"],
        [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ],
    )


def detect_binaries() -> Dict[str, Dict[str, object]]:
    soffice = _find_binary(
        ["soffice", "libreoffice"],
        [
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        ],
    )
    gs = _find_binary(
        ["gs", "gswin64c", "gswin32c"],
        [
            r"C:\Program Files\gs\*\bin\gswin64c.exe",
            r"C:\Program Files (x86)\gs\*\bin\gswin32c.exe",
        ],
    )
    qpdf = _find_binary(
        ["qpdf"],
        [
            r"C:\Program Files\qpdf*\bin\qpdf.exe",
        ],
    )
    mutool = _find_binary(
        ["mutool"],
        [
            r"C:\Program Files\MuPDF\mutool.exe",
        ],
    )
    tesseract = _find_binary(
        ["tesseract"],
        [
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        ],
    )
    chromium = _find_playwright_chromium()

    return {
        "soffice": {"installed": bool(soffice), "path": soffice},
        "gs": {"installed": bool(gs), "path": gs},
        "qpdf": {"installed": bool(qpdf), "path": qpdf},
        "mutool": {"installed": bool(mutool), "path": mutool},
        "tesseract": {"installed": bool(tesseract), "path": tesseract},
        "chromium": {"installed": bool(chromium), "path": chromium},
    }


TOOL_DEFINITIONS: List[Dict[str, object]] = [
    {
        "id": "merge",
        "name": "Merge PDF",
        "category": "Organize",
        "description": "Combine multiple PDF documents into a single ordered PDF.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": True,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "split",
        "name": "Split PDF",
        "category": "Organize",
        "description": "Split a PDF by page ranges, fixed intervals, or extract every page.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "organize",
        "name": "Organize Pages",
        "category": "Organize",
        "description": "Reorder, rotate, and delete individual pages visually.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "remove_pages",
        "name": "Remove Pages",
        "category": "Organize",
        "description": "Delete specified pages or ranges from a PDF document.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "extract_pages",
        "name": "Extract Pages",
        "category": "Organize",
        "description": "Extract selected pages into a new PDF or separate PDF files.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "compress",
        "name": "Compress PDF",
        "category": "Optimize",
        "description": "Reduce PDF file size using clean-room DPI downsampling and stream recompression.",
        "engine": "PyMuPDF + Pillow",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "repair",
        "name": "Repair PDF",
        "category": "Optimize",
        "description": "Recover and rebuild damaged PDF cross-references and streams.",
        "engine": "PyMuPDF / qpdf / Ghostscript",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "ocr",
        "name": "OCR PDF",
        "category": "Optimize",
        "description": "Add a searchable text layer to scanned PDFs using Tesseract OCR.",
        "engine": "OCRmyPDF + Tesseract",
        "requires": ["tesseract", "gs"],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "images_to_pdf",
        "name": "Images to PDF",
        "category": "Convert to PDF",
        "description": "Convert PNG, JPG, WebP, or TIFF images into a formatted PDF.",
        "engine": "PyMuPDF + Pillow",
        "requires": [],
        "accepts_multiple": True,
        "accepted_extensions": [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif", ".gif"],
    },
    {
        "id": "word_to_pdf",
        "name": "Word to PDF",
        "category": "Convert to PDF",
        "description": "Convert DOC and DOCX documents to PDF via LibreOffice.",
        "engine": "LibreOffice Headless",
        "requires": ["soffice"],
        "accepts_multiple": False,
        "accepted_extensions": [".doc", ".docx", ".odt", ".rtf"],
    },
    {
        "id": "excel_to_pdf",
        "name": "Excel to PDF",
        "category": "Convert to PDF",
        "description": "Convert XLS, XLSX, and CSV spreadsheets to PDF via LibreOffice.",
        "engine": "LibreOffice Headless",
        "requires": ["soffice"],
        "accepts_multiple": False,
        "accepted_extensions": [".xls", ".xlsx", ".ods", ".csv"],
    },
    {
        "id": "ppt_to_pdf",
        "name": "PowerPoint to PDF",
        "category": "Convert to PDF",
        "description": "Convert PPT and PPTX presentations to PDF via LibreOffice.",
        "engine": "LibreOffice Headless",
        "requires": ["soffice"],
        "accepts_multiple": False,
        "accepted_extensions": [".ppt", ".pptx", ".odp"],
    },
    {
        "id": "html_to_pdf",
        "name": "HTML to PDF",
        "category": "Convert to PDF",
        "description": "Render web URLs or HTML files to PDF using headless Chromium.",
        "engine": "Playwright Chromium",
        "requires": ["chromium"],
        "accepts_multiple": False,
        "accepted_extensions": [".html", ".htm"],
    },
    {
        "id": "pdf_to_images",
        "name": "PDF to Images",
        "category": "Convert from PDF",
        "description": "Export PDF pages as high-resolution PNG or JPEG images in a ZIP archive.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "pdf_to_word",
        "name": "PDF to Word",
        "category": "Convert from PDF",
        "description": "Convert PDF pages into an editable DOCX Word document.",
        "engine": "pdf2docx",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "pdf_to_excel",
        "name": "PDF to Excel",
        "category": "Convert from PDF",
        "description": "Extract tables and structured text from PDF pages into an XLSX workbook.",
        "engine": "pdfplumber + openpyxl",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "pdf_to_ppt",
        "name": "PDF to PowerPoint",
        "category": "Convert from PDF",
        "description": "Convert PDF pages into slides inside a PPTX presentation.",
        "engine": "PyMuPDF + python-pptx",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "pdf_to_pdfa",
        "name": "PDF to PDF/A",
        "category": "Convert from PDF",
        "description": "Convert PDF documents to ISO-compliant archival PDF/A-1b, 2b, or 3b.",
        "engine": "Ghostscript",
        "requires": ["gs"],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "rotate",
        "name": "Rotate PDF",
        "category": "Edit",
        "description": "Rotate all or selected PDF pages by 90, 180, or 270 degrees.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "crop",
        "name": "Crop PDF",
        "category": "Edit",
        "description": "Trim visible page margins using normalized or point bounding boxes.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "watermark",
        "name": "Watermark PDF",
        "category": "Edit",
        "description": "Stamp customizable text or image watermarks across PDF pages.",
        "engine": "PyMuPDF + Pillow",
        "requires": [],
        "accepts_multiple": True,
        "accepted_extensions": [".pdf", ".png", ".jpg", ".jpeg"],
    },
    {
        "id": "page_numbers",
        "name": "Page Numbers",
        "category": "Edit",
        "description": "Add formatted page numbers at any of 6 page anchor positions.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "sign",
        "name": "Sign PDF",
        "category": "Edit",
        "description": "Place a signature image onto specific coordinates and pages of a PDF.",
        "engine": "PyMuPDF + Pillow",
        "requires": [],
        "accepts_multiple": True,
        "accepted_extensions": [".pdf", ".png", ".jpg", ".jpeg"],
    },
    {
        "id": "compare",
        "name": "Compare PDFs",
        "category": "Edit",
        "description": "Compare two PDFs for text differences and pixel-level visual overlays.",
        "engine": "PyMuPDF + Pillow",
        "requires": [],
        "accepts_multiple": True,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "protect",
        "name": "Protect PDF",
        "category": "Security",
        "description": "Encrypt PDFs with AES-256 (/AESV3) passwords and granular permission bitmasks.",
        "engine": "PyMuPDF (AES-256)",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "unlock",
        "name": "Unlock PDF",
        "category": "Security",
        "description": "Remove password protection and restrictions from an encrypted PDF.",
        "engine": "PyMuPDF",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "redact",
        "name": "Redact PDF",
        "category": "Security",
        "description": "Permanently strip sensitive text, vectors, and metadata from PDFs.",
        "engine": "PyMuPDF Redaction",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "ai_summarize",
        "name": "AI Summarize",
        "category": "AI Tools",
        "description": "Summarize PDF text using local Ollama, OpenAI API, or offline TextRank.",
        "engine": "Ollama / OpenAI / Offline TextRank",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
    {
        "id": "ai_translate",
        "name": "AI Translate",
        "category": "AI Tools",
        "description": "Translate PDF content using local Ollama, OpenAI API, or offline fallback.",
        "engine": "Ollama / OpenAI / Offline Fallback",
        "requires": [],
        "accepts_multiple": False,
        "accepted_extensions": [".pdf"],
    },
]

BINARY_DEP_NAMES = {
    "soffice": "libreoffice",
    "gs": "ghostscript",
    "qpdf": "qpdf",
    "mutool": "mupdf-tools",
    "tesseract": "tesseract",
    "chromium": "chromium",
}


def build_tools_catalog() -> Dict[str, object]:
    binaries = detect_binaries()
    tools = []
    for item in TOOL_DEFINITIONS:
        requires: List[str] = list(item["requires"])  # type: ignore[arg-type]
        missing = [
            BINARY_DEP_NAMES.get(bin_key, bin_key)
            for bin_key in requires
            if not binaries.get(bin_key, {}).get("installed", False)
        ]
        tools.append(
            {
                "id": item["id"],
                "name": item["name"],
                "category": item["category"],
                "description": item["description"],
                "ready": len(missing) == 0,
                "engine": item["engine"],
                "missing_dependencies": missing,
                "accepts_multiple": item["accepts_multiple"],
                "accepted_extensions": item["accepted_extensions"],
            }
        )
    return {"tools": tools, "binaries": binaries}


def get_tool_definition(tool_id: str) -> Optional[Dict[str, object]]:
    for item in TOOL_DEFINITIONS:
        if item["id"] == tool_id:
            return item
    return None
