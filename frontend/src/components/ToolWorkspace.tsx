import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Play } from "lucide-react";
import { createJob, fetchJobStatus } from "../api/client";
import type {
  CanonicalToolId,
  JobStatusResponse,
  NormalizedBox,
  OrganizePageItem,
  RedactionBox,
  SignaturePlacement,
  ToolInfo,
} from "../types/api";
import { formatPageSelection, parsePageSelection } from "../utils/geometry";
import { CompareViewer } from "./CompareViewer";
import { getToolIcon } from "./Dashboard";
import { FileDropzone } from "./FileDropzone";
import { JobProgressCard } from "./JobProgressCard";
import { OrganizePageGrid } from "./OrganizePageGrid";
import type { SignatureValue } from "./SignaturePad";
import { ToolOptionsPanel } from "./ToolOptionsPanel";
import { VisualPageCanvas } from "./VisualPageCanvas";

interface ToolWorkspaceProps {
  tool: ToolInfo;
}

function getDefaultOptions(toolId: CanonicalToolId): Record<string, unknown> {
  switch (toolId) {
    case "split":
      return { mode: "ranges", ranges: "1-2, 3-end", merge_ranges: false, fixed_count: 2 };
    case "extract_pages":
      return { pages: "all", separate: false };
    case "compress":
      return { level: "recommended", force_downsample: false };
    case "repair":
      return { mode: "auto" };
    case "ocr":
      return { language: "eng", deskew: true, clean: true, skip_text: true, force_ocr: false };
    case "images_to_pdf":
      return { page_size: "fit", orientation: "auto", margin: "none" };
    case "html_to_pdf":
      return {
        _html_source_mode: "url",
        url: "https://example.com",
        html_content:
          "<!doctype html>\n<html>\n  <body style='font-family: sans-serif; padding: 32px;'>\n    <h1>OpenPDF Web Document</h1>\n    <p>Rendered via headless Chromium.</p>\n  </body>\n</html>",
        page_size: "A4",
        landscape: false,
        print_background: true,
        margin: "10mm",
      };
    case "pdf_to_images":
      return { format: "png", dpi: 150, quality: 90, pages: "all" };
    case "pdf_to_excel":
      return { merge_sheets: false, extract_text_fallback: true };
    case "pdf_to_ppt":
      return { dpi: 150 };
    case "pdf_to_pdfa":
      return { conformance: "2b" };
    case "rotate":
      return { angle: 90, pages: "all" };
    case "crop":
      return { pages: "all" };
    case "watermark":
      return {
        type: "text",
        text: "CONFIDENTIAL",
        font_size: 48,
        color: "#64748b",
        position: "center",
        opacity: 0.35,
        rotation: 45,
        layer: "over",
        scale: 0.35,
      };
    case "page_numbers":
      return {
        position: "bottom-center",
        template: "Page {n} of {total}",
        start_number: 1,
        from_page: 1,
        font_size: 11,
        margin: 24,
      };
    case "protect":
      return {
        user_password: "",
        owner_password: "",
        allow_print: true,
        allow_print_hq: false,
        allow_copy: false,
        allow_modify: false,
        allow_annotate: false,
        allow_forms: false,
        allow_assemble: false,
        allow_accessibility: true,
      };
    case "unlock":
      return { password: "" };
    case "redact":
      return {
        keywords: [],
        case_sensitive: false,
        scrub_metadata: true,
        fill_color: "#000000",
      };
    case "ai_summarize":
      return { provider: "auto", style: "bullet", max_sentences: 7 };
    case "ai_translate":
      return { provider: "auto", source_language: "auto", target_language: "Spanish" };
    default:
      return {};
  }
}

export const ToolWorkspace: React.FC<ToolWorkspaceProps> = ({ tool }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [options, setOptions] = useState<Record<string, unknown>>(() =>
    getDefaultOptions(tool.id)
  );
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [cropBox, setCropBox] = useState<NormalizedBox>([0.08, 0.08, 0.92, 0.92]);
  const [signature, setSignature] = useState<SignatureValue>({
    mode: "draw",
    imageBase64: null,
    signatureText: "",
  });
  const [signPlacements, setSignPlacements] = useState<SignaturePlacement[]>([]);
  const [organizeItems, setOrganizeItems] = useState<OrganizePageItem[]>([]);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [gridPageCount, setGridPageCount] = useState<number>(0);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [job, setJob] = useState<JobStatusResponse | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    stopPolling();
    setFiles([]);
    setOptions(getDefaultOptions(tool.id));
    setRedactions([]);
    setCropBox([0.08, 0.08, 0.92, 0.92]);
    setSignature({ mode: "draw", imageBase64: null, signatureText: "" });
    setSignPlacements([]);
    setOrganizeItems([]);
    setSelectedPages([]);
    setGridPageCount(0);
    setSubmitting(false);
    setSubmitError(null);
    setJob(null);
    return () => stopPolling();
  }, [tool.id]);

  // Sync visual page clicks for remove_pages / extract_pages into options.pages
  const handleSelectedPagesChange = (nextPages: number[]) => {
    setSelectedPages(nextPages);
    const spec = formatPageSelection(nextPages);
    setOptions((prev) => ({
      ...prev,
      pages: spec || (tool.id === "extract_pages" ? "all" : ""),
    }));
  };

  const handleOptionsChange = (next: Record<string, unknown>) => {
    setOptions(next);
    if ((tool.id === "remove_pages" || tool.id === "extract_pages") && gridPageCount > 0) {
      setSelectedPages(parsePageSelection(String(next.pages ?? ""), gridPageCount));
    }
  };

  if (tool.id === "compare") {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            {getToolIcon(tool.id)}
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{tool.name}</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">{tool.description}</p>
          </div>
        </div>
        <CompareViewer />
      </div>
    );
  }

  const isHtmlUrlOrRaw =
    tool.id === "html_to_pdf" &&
    String(options._html_source_mode || "url") !== "file";

  const pdfFiles = files.filter((f) => f.name.toLowerCase().endsWith(".pdf"));
  const nonPdfFiles = files.filter((f) => !f.name.toLowerCase().endsWith(".pdf"));
  const primaryPdfFile = pdfFiles[0] || null;

  const validateBeforeSubmit = (): string | null => {
    if (!isHtmlUrlOrRaw && files.length === 0) {
      return "Please upload at least one file before running this tool.";
    }
    if (tool.id === "merge" && files.length < 2) {
      return "Please select at least 2 PDF files to merge.";
    }
    if (tool.id === "split" && String(options.mode || "ranges") === "ranges") {
      if (!String(options.ranges || "").trim()) {
        return "Enter at least one page range to split (e.g. 1-2, 3-end).";
      }
    }
    if (tool.id === "organize" && organizeItems.length > 0 && organizeItems.every((it) => it.deleted)) {
      return "Cannot delete all pages from the document.";
    }
    if (tool.id === "pdf_to_word") {
      const start = options.start_page ? Number(options.start_page) : null;
      const end = options.end_page ? Number(options.end_page) : null;
      if (start !== null && end !== null && start > end) {
        return "Start page cannot be greater than end page.";
      }
    }
    if (tool.id === "crop") {
      if (Math.abs(cropBox[2] - cropBox[0]) < 0.01 || Math.abs(cropBox[3] - cropBox[1]) < 0.01) {
        return "Crop region is too small. Drag a larger rectangle on the page preview.";
      }
    }
    if (tool.id === "watermark") {
      if (!primaryPdfFile) {
        return "Please upload a PDF file to watermark.";
      }
      if (String(options.type || "text") === "image" && nonPdfFiles.length === 0 && !options.image_base64) {
        return "Image watermark mode requires uploading an image file (PNG/JPG) alongside your PDF.";
      }
    }
    if (tool.id === "html_to_pdf") {
      const m = String(options._html_source_mode || "url");
      if (m === "url" && !String(options.url || "").trim()) {
        return "Enter a valid web URL to render.";
      }
      if (m === "raw" && !String(options.html_content || "").trim()) {
        return "Enter HTML markup to render.";
      }
    }
    if (tool.id === "protect") {
      if (!String(options.user_password || "").trim() && !String(options.owner_password || "").trim()) {
        return "Provide a user password or owner password to encrypt the PDF.";
      }
    }
    if (tool.id === "remove_pages" && !String(options.pages || "").trim()) {
      return "Select or specify at least one page to remove.";
    }
    if (tool.id === "redact") {
      const kws = Array.isArray(options.keywords) ? options.keywords : [];
      if (redactions.length === 0 && kws.length === 0) {
        return "Draw at least one redaction box on the page preview or add a keyword.";
      }
    }
    if (tool.id === "sign") {
      if (!primaryPdfFile) {
        return "Please upload a PDF document to sign.";
      }
      const hasPadImage = Boolean(signature.imageBase64);
      const hasPadText = signature.mode === "type" && Boolean(signature.signatureText.trim());
      const hasDroppedImage = nonPdfFiles.length > 0;
      if (!hasPadImage && !hasPadText && !hasDroppedImage) {
        return "Draw, type, or upload your signature before signing.";
      }
      if (signPlacements.length === 0) {
        return "Click or drag on the page preview to place your signature.";
      }
    }
    return null;
  };

  const buildSubmissionOptions = (): Record<string, unknown> => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(options)) {
      if (!k.startsWith("_")) {
        clean[k] = v;
      }
    }

    if (tool.id === "html_to_pdf") {
      const m = String(options._html_source_mode || "url");
      if (m === "url") {
        delete clean.html_content;
      } else if (m === "raw") {
        delete clean.url;
      } else {
        delete clean.url;
        delete clean.html_content;
      }
    }

    if (tool.id === "redact") {
      clean.unit = "normalized";
      clean.redactions = redactions.map((r) => ({
        page: r.page,
        box: r.box,
        unit: "normalized",
      }));
    }

    if (tool.id === "crop") {
      clean.unit = "normalized";
      clean.box = cropBox;
    }

    if (tool.id === "sign") {
      clean.unit = "normalized";
      if (signature.imageBase64) {
        clean.image_base64 = signature.imageBase64;
      } else if (signature.mode === "type" && signature.signatureText.trim()) {
        clean.signature_text = signature.signatureText.trim();
      }
      clean.placements = signPlacements.map((p) => ({
        page: p.page,
        box: p.box,
        unit: "normalized",
      }));
    }

    if (tool.id === "organize" && organizeItems.length > 0) {
      clean.pages = organizeItems
        .filter((it) => !it.deleted)
        .map((it) => ({ page: it.page, rotate: it.rotate }));
    }

    return clean;
  };

  const handleRun = async () => {
    const validationError = validateBeforeSubmit();
    if (validationError) {
      setSubmitError(validationError);
      return;
    }

    stopPolling();
    setSubmitting(true);
    setSubmitError(null);
    setJob(null);

    try {
      let payloadFiles: File[];
      if (isHtmlUrlOrRaw) {
        payloadFiles = [];
      } else if (tool.id === "watermark" && primaryPdfFile) {
        payloadFiles = [primaryPdfFile, ...nonPdfFiles];
      } else if (tool.id === "sign" && primaryPdfFile) {
        const hasPadSignature =
          Boolean(signature.imageBase64) ||
          (signature.mode === "type" && Boolean(signature.signatureText.trim()));
        payloadFiles = hasPadSignature ? [primaryPdfFile] : [primaryPdfFile, ...nonPdfFiles];
      } else {
        payloadFiles = files;
      }
      const payloadOpts = buildSubmissionOptions();
      const { job_id } = await createJob(tool.id, payloadFiles, payloadOpts);

      const initialStatus = await fetchJobStatus(job_id);
      setJob(initialStatus);

      if (initialStatus.status !== "completed" && initialStatus.status !== "failed") {
        pollTimerRef.current = window.setInterval(async () => {
          try {
            const updated = await fetchJobStatus(job_id);
            setJob(updated);
            if (updated.status === "completed" || updated.status === "failed") {
              stopPolling();
            }
          } catch (pollErr) {
            stopPolling();
            setSubmitError(
              pollErr instanceof Error ? pollErr.message : "Lost connection while polling job."
            );
          }
        }, 400);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to start processing job.");
    } finally {
      setSubmitting(false);
    }
  };

  const showVisualCanvas =
    tool.id === "redact" || tool.id === "crop" || tool.id === "sign";
  const showOrganizeGrid =
    tool.id === "organize" || tool.id === "remove_pages" || tool.id === "extract_pages";

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Tool Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            {getToolIcon(tool.id)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{tool.name}</h1>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {tool.engine}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{tool.description}</p>
          </div>
        </div>
      </div>

      {!tool.ready && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <span className="font-semibold">
              Docker / Binary Required: {tool.missing_dependencies.join(", ")}
            </span>
            <p className="mt-0.5 opacity-90">
              This tool requires external host binaries not currently detected on the backend.
              Install them locally or run the OpenPDF Web Docker image to execute it.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-6">
        {/* Upload Area (hidden when HTML-to-PDF is in URL or Raw HTML mode) */}
        {!isHtmlUrlOrRaw && (
          <FileDropzone
            files={files}
            onChange={(next) => {
              const nextPdf =
                next.find((f) => f.name.toLowerCase().endsWith(".pdf")) || null;
              if (nextPdf !== primaryPdfFile) {
                setRedactions([]);
                setSignPlacements([]);
                setCropBox([0.08, 0.08, 0.92, 0.92]);
                setOrganizeItems([]);
                setSelectedPages([]);
                setGridPageCount(0);
                setJob(null);
              }
              setFiles(next);
              setSubmitError(null);
            }}
            acceptsMultiple={tool.accepts_multiple}
            acceptedExtensions={tool.accepted_extensions}
          />
        )}

        {/* Options Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3.5 text-sm font-bold text-slate-900 dark:text-white">
            Tool Options
          </h2>
          <ToolOptionsPanel
            toolId={tool.id}
            options={options}
            onChange={handleOptionsChange}
            redactions={redactions}
            onRemoveRedaction={(id) =>
              setRedactions((prev) => prev.filter((r) => r.id !== id))
            }
            onClearRedactions={() => setRedactions([])}
            cropBox={cropBox}
            onChangeCropBox={setCropBox}
            signature={signature}
            onChangeSignature={setSignature}
            signPlacements={signPlacements}
            onRemoveSignPlacement={(id) =>
              setSignPlacements((prev) => prev.filter((p) => p.id !== id))
            }
          />
        </div>

        {/* Visual Canvas for Redact / Crop / Sign */}
        {showVisualCanvas && (
          <VisualPageCanvas
            file={primaryPdfFile}
            mode={tool.id as "redact" | "crop" | "sign"}
            redactions={redactions}
            onChangeRedactions={setRedactions}
            cropBox={cropBox}
            onChangeCropBox={setCropBox}
            signatureImageBase64={signature.imageBase64}
            signPlacements={signPlacements}
            onChangeSignPlacements={setSignPlacements}
          />
        )}

        {/* Visual Page Grid for Organize / Remove Pages / Extract Pages */}
        {showOrganizeGrid && (
          <OrganizePageGrid
            file={primaryPdfFile}
            mode={tool.id as "organize" | "remove_pages" | "extract_pages"}
            items={organizeItems}
            onChangeItems={setOrganizeItems}
            selectedPages={selectedPages}
            onChangeSelectedPages={handleSelectedPagesChange}
            onPageCountChange={setGridPageCount}
          />
        )}

        {submitError && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
            {submitError}
          </div>
        )}

        {/* Run Button */}
        <div className="flex justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={handleRun}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Submitting job...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Run {tool.name}
              </>
            )}
          </button>
        </div>

        {/* Live Job Progress & Result */}
        {job && (
          <JobProgressCard
            job={job}
            onReset={() => {
              stopPolling();
              setJob(null);
              setSubmitError(null);
            }}
          />
        )}
      </div>
    </div>
  );
};
