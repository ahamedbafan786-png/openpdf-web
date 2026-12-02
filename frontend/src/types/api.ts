export type ToolCategory =
  | "Organize"
  | "Optimize"
  | "Convert to PDF"
  | "Convert from PDF"
  | "Edit"
  | "Security"
  | "AI Tools";

export const TOOL_CATEGORIES: ToolCategory[] = [
  "Organize",
  "Optimize",
  "Convert to PDF",
  "Convert from PDF",
  "Edit",
  "Security",
  "AI Tools",
];

export type CanonicalToolId =
  | "merge"
  | "split"
  | "organize"
  | "remove_pages"
  | "extract_pages"
  | "compress"
  | "repair"
  | "ocr"
  | "images_to_pdf"
  | "word_to_pdf"
  | "excel_to_pdf"
  | "ppt_to_pdf"
  | "html_to_pdf"
  | "pdf_to_images"
  | "pdf_to_word"
  | "pdf_to_excel"
  | "pdf_to_ppt"
  | "pdf_to_pdfa"
  | "rotate"
  | "crop"
  | "watermark"
  | "page_numbers"
  | "sign"
  | "compare"
  | "protect"
  | "unlock"
  | "redact"
  | "ai_summarize"
  | "ai_translate";

export type BinaryKey =
  | "soffice"
  | "gs"
  | "qpdf"
  | "mutool"
  | "tesseract"
  | "chromium";

export interface BinaryStatus {
  installed: boolean;
  path?: string | null;
}

export type BinariesMap = Record<string, BinaryStatus | boolean>;

export interface ToolInfo {
  id: CanonicalToolId;
  name: string;
  category: ToolCategory;
  description: string;
  ready: boolean;
  engine: string;
  missing_dependencies: string[];
  accepts_multiple: boolean;
  accepted_extensions: string[];
}

export interface ToolsResponse {
  tools: ToolInfo[];
  binaries: BinariesMap;
}

export interface JobCreateResponse {
  job_id: string;
}

export interface JobMetadata {
  filename?: string | null;
  content_type?: string | null;
  original_size: number;
  output_size: number;
  pages: number;
  notes?: string | null;
  summary_text?: string | null;
  translated_text?: string | null;
}

export type JobState = "queued" | "running" | "completed" | "failed";

export interface JobStatusResponse {
  job_id: string;
  tool: string;
  status: JobState;
  progress: number;
  result_url?: string | null;
  metadata: JobMetadata;
  error?: string | null;
}

export interface PreviewPage {
  page: number;
  width_pt: number;
  height_pt: number;
  image_base64: string;
}

export interface PreviewResponse {
  page_count: number;
  pages: PreviewPage[];
}

export interface TextChange {
  type: "equal" | "insert" | "delete" | "replace";
  text_a: string;
  text_b: string;
}

export interface PageTextDiff {
  page: number;
  changes: TextChange[];
  unified_diff: string;
}

export interface PageVisualDiff {
  page: number;
  diff_percent: number;
  image_a_base64: string;
  image_b_base64: string;
  diff_overlay_base64: string;
}

export interface CompareResponse {
  page_count_a: number;
  page_count_b: number;
  identical: boolean;
  text_diff: PageTextDiff[];
  page_diffs_base64: PageVisualDiff[];
}

export type NormalizedBox = [number, number, number, number];

export interface RedactionBox {
  id: string;
  page: number;
  box: NormalizedBox;
  unit: "normalized";
}

export interface SignaturePlacement {
  id: string;
  page: number;
  box: NormalizedBox;
  unit: "normalized";
}

export interface OrganizePageItem {
  id: string;
  page: number;
  rotate: number;
  deleted: boolean;
}
