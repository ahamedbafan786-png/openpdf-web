from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class BinaryStatus(BaseModel):
    installed: bool
    path: Optional[str] = None


class ToolInfo(BaseModel):
    id: str
    name: str
    category: Literal[
        "Organize",
        "Optimize",
        "Convert to PDF",
        "Convert from PDF",
        "Edit",
        "Security",
        "AI Tools",
    ]
    description: str
    ready: bool
    engine: str
    missing_dependencies: List[str] = Field(default_factory=list)
    accepts_multiple: bool
    accepted_extensions: List[str] = Field(default_factory=list)


class ToolsResponse(BaseModel):
    tools: List[ToolInfo]
    binaries: Dict[str, BinaryStatus]


class JobCreateResponse(BaseModel):
    job_id: str


class JobMetadata(BaseModel):
    filename: Optional[str] = None
    content_type: Optional[str] = None
    original_size: int = 0
    output_size: int = 0
    pages: int = 0
    notes: Optional[str] = None
    summary_text: Optional[str] = None
    translated_text: Optional[str] = None


class JobStatusResponse(BaseModel):
    job_id: str
    tool: str
    status: Literal["queued", "running", "completed", "failed"]
    progress: int = 0
    result_url: Optional[str] = None
    metadata: JobMetadata = Field(default_factory=JobMetadata)
    error: Optional[str] = None


class TextChange(BaseModel):
    type: Literal["equal", "insert", "delete", "replace"]
    text_a: str
    text_b: str


class PageTextDiff(BaseModel):
    page: int
    changes: List[TextChange] = Field(default_factory=list)
    unified_diff: str = ""


class PageVisualDiff(BaseModel):
    page: int
    diff_percent: float
    image_a_base64: str
    image_b_base64: str
    diff_overlay_base64: str


class CompareResponse(BaseModel):
    page_count_a: int
    page_count_b: int
    identical: bool
    text_diff: List[PageTextDiff] = Field(default_factory=list)
    page_diffs_base64: List[PageVisualDiff] = Field(default_factory=list)


class PreviewPage(BaseModel):
    page: int
    width_pt: float
    height_pt: float
    image_base64: str


class PreviewResponse(BaseModel):
    page_count: int
    pages: List[PreviewPage] = Field(default_factory=list)
