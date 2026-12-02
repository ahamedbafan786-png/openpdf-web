from __future__ import annotations

import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import JOBS_ROOT_DIR
from app.engines import ai, compress, core_pdf, office, security

CONTENT_TYPES = {
    ".pdf": "application/pdf",
    ".zip": "application/zip",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


@dataclass
class JobRecord:
    job_id: str
    tool: str
    work_dir: Path
    input_paths: List[str]
    options: Dict[str, Any]
    original_size: int
    status: str = "queued"
    progress: int = 0
    output_path: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
    error: Optional[str] = None

    def to_status_dict(self) -> Dict[str, Any]:
        return {
            "job_id": self.job_id,
            "tool": self.tool,
            "status": self.status,
            "progress": self.progress,
            "result_url": f"/api/jobs/{self.job_id}/download" if self.status == "completed" else None,
            "metadata": {
                "filename": self.metadata.get("filename"),
                "content_type": self.metadata.get("content_type"),
                "original_size": self.original_size,
                "output_size": self.metadata.get("output_size", 0),
                "pages": self.metadata.get("pages", 0),
                "notes": self.metadata.get("notes"),
                "summary_text": self.metadata.get("summary_text"),
                "translated_text": self.metadata.get("translated_text"),
            },
            "error": self.error,
        }


class JobManager:
    def __init__(self) -> None:
        self._jobs: Dict[str, JobRecord] = {}
        self._lock = threading.Lock()
        self._executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="openpdf-worker")

    def create_job(
        self,
        tool: str,
        work_dir: Path,
        input_paths: List[str],
        options: Dict[str, Any],
        original_size: int,
    ) -> JobRecord:
        job_id = str(uuid.uuid4())
        rec = JobRecord(
            job_id=job_id,
            tool=tool,
            work_dir=work_dir,
            input_paths=input_paths,
            options=options,
            original_size=original_size,
        )
        with self._lock:
            self._jobs[job_id] = rec
        self._executor.submit(self._run_job, job_id)
        return rec

    def get_job(self, job_id: str) -> Optional[JobRecord]:
        with self._lock:
            return self._jobs.get(job_id)

    def _update(self, job_id: str, **kwargs: Any) -> None:
        with self._lock:
            rec = self._jobs.get(job_id)
            if not rec:
                return
            for k, v in kwargs.items():
                setattr(rec, k, v)

    def _run_job(self, job_id: str) -> None:
        rec = self.get_job(job_id)
        if not rec:
            return
        self._update(job_id, status="running", progress=15)

        try:
            out_dir = rec.work_dir / "out"
            out_dir.mkdir(parents=True, exist_ok=True)

            first_stem = Path(rec.input_paths[0]).stem if rec.input_paths else "document"
            tool = rec.tool
            opts = rec.options
            inputs = rec.input_paths

            result_meta: Dict[str, Any] = {}
            out_path: str

            if tool == "merge":
                out_path = str(out_dir / "merged.pdf")
                result_meta = core_pdf.merge_pdfs(inputs, out_path, opts)
            elif tool == "split":
                res = core_pdf.split_pdf(inputs[0], str(out_dir), opts)
                out_path = res["output_path"]
                result_meta = res
            elif tool == "organize":
                out_path = str(out_dir / f"{first_stem}_organized.pdf")
                result_meta = core_pdf.organize_pdf(inputs[0], out_path, opts)
            elif tool == "remove_pages":
                out_path = str(out_dir / f"{first_stem}_removed.pdf")
                result_meta = core_pdf.remove_pages_pdf(inputs[0], out_path, opts)
            elif tool == "extract_pages":
                res = core_pdf.extract_pages_pdf(inputs[0], str(out_dir), opts)
                out_path = res["output_path"]
                result_meta = res
            elif tool == "compress":
                out_path = str(out_dir / f"{first_stem}_compressed.pdf")
                result_meta = compress.compress_pdf(
                    inputs[0],
                    out_path,
                    level=str(opts.get("level") or opts.get("preset") or "recommended"),
                    force_downsample=bool(opts.get("force_downsample", False)),
                )
            elif tool == "repair":
                out_path = str(out_dir / f"{first_stem}_repaired.pdf")
                result_meta = core_pdf.repair_pdf(inputs[0], out_path, opts)
            elif tool == "ocr":
                out_path = str(out_dir / f"{first_stem}_ocr.pdf")
                result_meta = office.ocr_pdf(inputs[0], out_path, opts)
            elif tool == "images_to_pdf":
                out_path = str(out_dir / f"{first_stem}_images.pdf")
                result_meta = core_pdf.images_to_pdf(inputs, out_path, opts)
            elif tool in ("word_to_pdf", "excel_to_pdf", "ppt_to_pdf"):
                out_path = str(out_dir / f"{first_stem}.pdf")
                result_meta = office.office_to_pdf(inputs[0], out_path, opts)
            elif tool == "html_to_pdf":
                out_path = str(out_dir / f"{first_stem}_html.pdf")
                result_meta = office.html_to_pdf(inputs, out_path, opts)
            elif tool == "pdf_to_images":
                res = core_pdf.pdf_to_images(inputs[0], str(out_dir), opts)
                out_path = res["output_path"]
                result_meta = res
            elif tool == "pdf_to_word":
                out_path = str(out_dir / f"{first_stem}.docx")
                result_meta = office.pdf_to_word(inputs[0], out_path, opts)
            elif tool == "pdf_to_excel":
                out_path = str(out_dir / f"{first_stem}.xlsx")
                result_meta = office.pdf_to_excel(inputs[0], out_path, opts)
            elif tool == "pdf_to_ppt":
                out_path = str(out_dir / f"{first_stem}.pptx")
                result_meta = office.pdf_to_ppt(inputs[0], out_path, opts)
            elif tool == "pdf_to_pdfa":
                out_path = str(out_dir / f"{first_stem}_pdfa.pdf")
                result_meta = office.pdf_to_pdfa(inputs[0], out_path, opts)
            elif tool == "rotate":
                out_path = str(out_dir / f"{first_stem}_rotated.pdf")
                result_meta = core_pdf.rotate_pdf(inputs[0], out_path, opts)
            elif tool == "crop":
                out_path = str(out_dir / f"{first_stem}_cropped.pdf")
                result_meta = core_pdf.crop_pdf(inputs[0], out_path, opts)
            elif tool == "watermark":
                out_path = str(out_dir / f"{first_stem}_watermarked.pdf")
                result_meta = core_pdf.watermark_pdf(inputs, out_path, opts)
            elif tool == "page_numbers":
                out_path = str(out_dir / f"{first_stem}_numbered.pdf")
                result_meta = core_pdf.add_page_numbers(inputs[0], out_path, opts)
            elif tool == "sign":
                out_path = str(out_dir / f"{first_stem}_signed.pdf")
                result_meta = core_pdf.sign_pdf(inputs, out_path, opts)
            elif tool == "compare":
                if len(inputs) < 2:
                    raise ValueError("Compare requires 2 PDF files.")
                out_path = str(out_dir / "comparison_report.pdf")
                result_meta = core_pdf.compare_pdfs_report_job(inputs[0], inputs[1], out_path, opts)
            elif tool == "protect":
                out_path = str(out_dir / f"{first_stem}_protected.pdf")
                result_meta = security.protect_pdf(inputs[0], out_path, opts)
            elif tool == "unlock":
                out_path = str(out_dir / f"{first_stem}_unlocked.pdf")
                result_meta = security.unlock_pdf(inputs[0], out_path, opts)
            elif tool == "redact":
                out_path = str(out_dir / f"{first_stem}_redacted.pdf")
                result_meta = core_pdf.redact_pdf(inputs[0], out_path, opts)
            elif tool == "ai_summarize":
                out_path = str(out_dir / f"{first_stem}_summary.txt")
                result_meta = ai.summarize_pdf(inputs[0], out_path, opts)
            elif tool == "ai_translate":
                out_path = str(out_dir / f"{first_stem}_translated.txt")
                result_meta = ai.translate_pdf(inputs[0], out_path, opts)
            else:
                raise ValueError(f"Unsupported tool '{tool}'.")

            if not os.path.isfile(out_path):
                raise RuntimeError("Processing completed without generating output file.")

            ext = Path(out_path).suffix.lower()
            filename = result_meta.get("filename") or os.path.basename(out_path)
            content_type = result_meta.get("content_type") or CONTENT_TYPES.get(ext, "application/octet-stream")
            output_size = os.path.getsize(out_path)

            final_meta = {
                "filename": filename,
                "content_type": content_type,
                "original_size": rec.original_size,
                "output_size": output_size,
                "pages": int(result_meta.get("pages", 0)),
                "notes": result_meta.get("notes"),
                "summary_text": result_meta.get("summary_text"),
                "translated_text": result_meta.get("translated_text"),
            }
            self._update(
                job_id,
                status="completed",
                progress=100,
                output_path=out_path,
                metadata=final_meta,
                error=None,
            )
        except Exception as exc:
            self._update(
                job_id,
                status="failed",
                progress=100,
                error=str(exc),
            )


job_manager = JobManager()


def allocate_job_dir() -> Path:
    d = JOBS_ROOT_DIR / str(uuid.uuid4())
    d.mkdir(parents=True, exist_ok=True)
    return d
