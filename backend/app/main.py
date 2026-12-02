from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import FRONTEND_DIST_DIR, build_tools_catalog, get_tool_definition
from app.engines import core_pdf
from app.jobs import allocate_job_dir, job_manager
from app.models import (
    CompareResponse,
    JobCreateResponse,
    JobStatusResponse,
    PreviewResponse,
    ToolsResponse,
)

app = FastAPI(
    title="OpenPDF Web API",
    version="1.0.0",
    description="Open-source self-hosted PDF processing suite.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/tools", response_model=ToolsResponse)
def list_tools() -> Dict[str, Any]:
    return build_tools_catalog()


@app.post("/api/jobs/{tool}", response_model=JobCreateResponse)
async def create_job(
    tool: str,
    files: Optional[List[UploadFile]] = File(default=None),
    file: Optional[UploadFile] = File(default=None),
    options: str = Form(default="{}"),
) -> Dict[str, str]:
    tool_def = get_tool_definition(tool)
    if not tool_def:
        raise HTTPException(status_code=404, detail=f"Unknown tool '{tool}'.")

    # Verify host readiness for tools requiring external binaries
    catalog = build_tools_catalog()
    tool_info = next((t for t in catalog["tools"] if t["id"] == tool), None)
    if tool_info and not tool_info["ready"]:
        missing = ", ".join(tool_info["missing_dependencies"])
        raise HTTPException(
            status_code=503,
            detail=f"Tool '{tool}' is not ready on this host. Missing dependencies: {missing}.",
        )

    try:
        parsed_options: Dict[str, Any] = json.loads(options) if options else {}
        if not isinstance(parsed_options, dict):
            raise ValueError("options JSON must be an object.")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid options JSON: {exc}") from exc

    upload_list: List[UploadFile] = []
    if files:
        upload_list.extend(files)
    if file is not None and not upload_list:
        upload_list.append(file)

    if not upload_list:
        if tool == "html_to_pdf" and (parsed_options.get("url") or parsed_options.get("html_content") or parsed_options.get("html")):
            pass
        else:
            raise HTTPException(status_code=400, detail=f"Tool '{tool}' requires at least one uploaded file.")

    work_dir = allocate_job_dir()
    in_dir = work_dir / "in"
    in_dir.mkdir(parents=True, exist_ok=True)

    saved_paths: List[str] = []
    total_size = 0
    for idx, up in enumerate(upload_list):
        safe_name = os.path.basename(up.filename or f"input_{idx}.bin") or f"input_{idx}.bin"
        dest = in_dir / f"{idx:02d}_{safe_name}"
        content = await up.read()
        total_size += len(content)
        with open(dest, "wb") as f:
            f.write(content)
        saved_paths.append(str(dest))

    if total_size == 0 and tool == "html_to_pdf":
        html_raw = parsed_options.get("html_content") or parsed_options.get("html") or ""
        if isinstance(html_raw, str):
            total_size = len(html_raw.encode("utf-8"))

    rec = job_manager.create_job(
        tool=tool,
        work_dir=work_dir,
        input_paths=saved_paths,
        options=parsed_options,
        original_size=total_size,
    )
    return {"job_id": rec.job_id}


@app.get("/api/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str) -> Dict[str, Any]:
    rec = job_manager.get_job(job_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return rec.to_status_dict()


@app.get("/api/jobs/{job_id}/download")
def download_job_result(job_id: str) -> FileResponse:
    rec = job_manager.get_job(job_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    if rec.status != "completed" or not rec.output_path or not os.path.isfile(rec.output_path):
        raise HTTPException(
            status_code=409,
            detail=f"Job '{job_id}' is not ready for download (status={rec.status}).",
        )

    filename = rec.metadata.get("filename") or os.path.basename(rec.output_path)
    content_type = rec.metadata.get("content_type") or "application/octet-stream"
    return FileResponse(
        path=rec.output_path,
        media_type=content_type,
        filename=filename,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/compare", response_model=CompareResponse)
async def compare_pdfs_endpoint(
    file_a: Optional[UploadFile] = File(default=None),
    file_b: Optional[UploadFile] = File(default=None),
    files: Optional[List[UploadFile]] = File(default=None),
    dpi: int = Form(default=100),
) -> Dict[str, Any]:
    if file_a is not None and file_b is not None:
        up_a, up_b = file_a, file_b
    elif files and len(files) >= 2:
        up_a, up_b = files[0], files[1]
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide 'file_a' and 'file_b' (or 'files' with 2 PDF files).",
        )

    bytes_a = await up_a.read()
    bytes_b = await up_b.read()
    try:
        return core_pdf.compare_pdfs_data(bytes_a, bytes_b, dpi=dpi)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to compare PDFs: {exc}") from exc


@app.post("/api/preview", response_model=PreviewResponse)
async def preview_pdf_endpoint(
    request: Request,
    file: UploadFile = File(...),
    dpi: Optional[int] = Form(default=None),
) -> Dict[str, Any]:
    if dpi is not None:
        eff_dpi = dpi
    else:
        q_dpi = request.query_params.get("dpi")
        eff_dpi = int(q_dpi) if q_dpi is not None else 100
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        return core_pdf.render_preview(pdf_bytes, dpi=eff_dpi)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to render PDF preview: {exc}") from exc


# Serve built frontend SPA when available (must be mounted AFTER all /api/* routes)
if FRONTEND_DIST_DIR.is_dir():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_DIST_DIR.resolve() in candidate.parents:
            return FileResponse(str(candidate))
        index_html = FRONTEND_DIST_DIR / "index.html"
        if index_html.is_file():
            return FileResponse(str(index_html))
        raise HTTPException(status_code=404, detail="Frontend index.html not found.")
