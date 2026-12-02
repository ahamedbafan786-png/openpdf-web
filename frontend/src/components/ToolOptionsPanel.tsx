import React, { useState } from "react";
import { Eye, EyeOff, Plus, Shield, X } from "lucide-react";
import type {
  CanonicalToolId,
  NormalizedBox,
  RedactionBox,
  SignaturePlacement,
} from "../types/api";
import { SignaturePad, type SignatureValue } from "./SignaturePad";

interface ToolOptionsPanelProps {
  toolId: CanonicalToolId;
  options: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  // Redact helpers
  redactions: RedactionBox[];
  onRemoveRedaction: (id: string) => void;
  onClearRedactions: () => void;
  // Crop helpers
  cropBox: NormalizedBox;
  onChangeCropBox: (box: NormalizedBox) => void;
  // Sign helpers
  signature: SignatureValue;
  onChangeSignature: (sig: SignatureValue) => void;
  signPlacements: SignaturePlacement[];
  onRemoveSignPlacement: (id: string) => void;
}

const WATERMARK_POSITIONS = [
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  "center",
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;

const PAGE_NUMBER_POSITIONS = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;

export const ToolOptionsPanel: React.FC<ToolOptionsPanelProps> = ({
  toolId,
  options,
  onChange,
  redactions,
  onRemoveRedaction,
  onClearRedactions,
  cropBox,
  onChangeCropBox,
  signature,
  onChangeSignature,
  signPlacements,
  onRemoveSignPlacement,
}) => {
  const [keywordInput, setKeywordInput] = useState("");
  const [showUserPw, setShowUserPw] = useState(false);
  const [showOwnerPw, setShowOwnerPw] = useState(false);
  const [showUnlockPw, setShowUnlockPw] = useState(false);

  const setOpt = (key: string, val: unknown) => {
    onChange({ ...options, [key]: val });
  };

  const labelCls = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5";
  const inputCls =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

  switch (toolId) {
    case "merge":
      return (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Use the up/down arrows in the file list to set the exact document merge order. All
          pages and bookmarks will be combined in sequence.
        </p>
      );

    case "split": {
      const mode = String(options.mode || "ranges");
      return (
        <div className="space-y-4">
          <div>
            <span className={labelCls}>Split Mode</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: "ranges", title: "By Ranges", desc: "e.g. 1-3, 4-5, 7" },
                { id: "fixed", title: "Fixed Interval", desc: "Every N pages" },
                { id: "extract_all", title: "All Pages", desc: "One PDF per page" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setOpt("mode", m.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    mode === m.id
                      ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40"
                      : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {m.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {mode === "ranges" && (
            <div className="space-y-3">
              <div>
                <label htmlFor="split-ranges" className={labelCls}>
                  Page Ranges (comma-separated groups)
                </label>
                <input
                  id="split-ranges"
                  type="text"
                  value={String(options.ranges ?? "1-2, 3-end")}
                  onChange={(e) => setOpt("ranges", e.target.value)}
                  placeholder="e.g. 1-3, 4-6, 7"
                  className={inputCls}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(options.merge_ranges)}
                  onChange={(e) => setOpt("merge_ranges", e.target.checked)}
                  className="h-4 w-4 rounded accent-sky-600"
                />
                Merge all specified ranges into a single PDF output
              </label>
            </div>
          )}

          {mode === "fixed" && (
            <div>
              <label htmlFor="split-fixed" className={labelCls}>
                Pages per split file
              </label>
              <input
                id="split-fixed"
                type="number"
                min={1}
                value={Number(options.fixed_count ?? 2)}
                onChange={(e) => setOpt("fixed_count", Math.max(1, Number(e.target.value) || 1))}
                className={inputCls}
              />
            </div>
          )}
        </div>
      );
    }

    case "organize":
      return (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Use the visual page grid to reorder, rotate 90&deg;, or delete pages before saving your
          reorganized PDF.
        </p>
      );

    case "remove_pages":
      return (
        <div>
          <label htmlFor="remove-pages-spec" className={labelCls}>
            Pages to Remove (1-based)
          </label>
          <input
            id="remove-pages-spec"
            type="text"
            value={String(options.pages ?? "")}
            onChange={(e) => setOpt("pages", e.target.value)}
            placeholder="e.g. 2, 4-6, end"
            className={inputCls}
          />
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Click pages in the visual grid or type comma-separated page numbers/ranges.
          </p>
        </div>
      );

    case "extract_pages":
      return (
        <div className="space-y-3">
          <div>
            <label htmlFor="extract-pages-spec" className={labelCls}>
              Pages to Extract
            </label>
            <input
              id="extract-pages-spec"
              type="text"
              value={String(options.pages ?? "all")}
              onChange={(e) => setOpt("pages", e.target.value)}
              placeholder="e.g. 1, 3-5 or all"
              className={inputCls}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(options.separate)}
              onChange={(e) => setOpt("separate", e.target.checked)}
              className="h-4 w-4 rounded accent-sky-600"
            />
            Export each extracted page as a separate PDF (ZIP)
          </label>
        </div>
      );

    case "compress": {
      const level = String(options.level || "recommended");
      const presets = [
        {
          id: "low",
          name: "Low Compression",
          badge: "Maximum Fidelity",
          desc: "Preserves original DPI; lossless stream deflation & JPEG 80 optimization.",
        },
        {
          id: "recommended",
          name: "Recommended",
          badge: "Balanced (150 DPI)",
          desc: "Downsamples images above 150 DPI with quality 60 & clean garbage collection.",
        },
        {
          id: "extreme",
          name: "Extreme Compression",
          badge: "Smallest Size (72 DPI)",
          desc: "Aggressive 72 DPI downsampling for minimal bandwidth & email sharing.",
        },
      ];
      return (
        <div className="space-y-3">
          <span className={labelCls}>Compression Preset</span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setOpt("level", p.id)}
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  level === p.id
                    ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/40"
                    : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {p.name}
                  </span>
                </div>
                <span className="mt-1 inline-block rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {p.badge}
                </span>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {p.desc}
                </p>
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(options.force_downsample)}
              onChange={(e) => setOpt("force_downsample", e.target.checked)}
              className="h-4 w-4 rounded accent-sky-600"
            />
            Force image recompression even when already small
          </label>
        </div>
      );
    }

    case "repair":
      return (
        <div>
          <label htmlFor="repair-mode" className={labelCls}>
            Recovery Pipeline
          </label>
          <select
            id="repair-mode"
            value={String(options.mode ?? "auto")}
            onChange={(e) => setOpt("mode", e.target.value)}
            className={inputCls}
          >
            <option value="auto">Auto (qpdf &rarr; mutool &rarr; PyMuPDF &rarr; gs)</option>
            <option value="qpdf">QPDF first</option>
            <option value="mutool">MuPDF clean first</option>
            <option value="gs">Ghostscript rewrite</option>
          </select>
        </div>
      );

    case "ocr":
      return (
        <div className="space-y-3">
          <div>
            <label htmlFor="ocr-lang" className={labelCls}>
              OCR Language (Tesseract code)
            </label>
            <select
              id="ocr-lang"
              value={String(options.language ?? "eng")}
              onChange={(e) => setOpt("language", e.target.value)}
              className={inputCls}
            >
              <option value="eng">English (eng)</option>
              <option value="spa">Spanish (spa)</option>
              <option value="fra">French (fra)</option>
              <option value="deu">German (deu)</option>
              <option value="ita">Italian (ita)</option>
              <option value="por">Portuguese (por)</option>
              <option value="ara">Arabic (ara)</option>
              <option value="chi_sim">Chinese Simplified (chi_sim)</option>
              <option value="jpn">Japanese (jpn)</option>
              <option value="eng+fra">English + French (eng+fra)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={options.deskew !== false}
                onChange={(e) => setOpt("deskew", e.target.checked)}
                className="h-4 w-4 rounded accent-sky-600"
              />
              Deskew tilted scans
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={options.clean !== false}
                onChange={(e) => setOpt("clean", e.target.checked)}
                className="h-4 w-4 rounded accent-sky-600"
              />
              Clean page background noise
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={options.skip_text !== false}
                onChange={(e) => setOpt("skip_text", e.target.checked)}
                className="h-4 w-4 rounded accent-sky-600"
              />
              Skip pages with existing text
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(options.force_ocr)}
                onChange={(e) => setOpt("force_ocr", e.target.checked)}
                className="h-4 w-4 rounded accent-sky-600"
              />
              Force OCR on all pages
            </label>
          </div>
        </div>
      );

    case "images_to_pdf":
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="img-page-size" className={labelCls}>
              Page Size
            </label>
            <select
              id="img-page-size"
              value={String(options.page_size ?? "fit")}
              onChange={(e) => setOpt("page_size", e.target.value)}
              className={inputCls}
            >
              <option value="fit">Fit to Image</option>
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </select>
          </div>
          <div>
            <label htmlFor="img-orient" className={labelCls}>
              Orientation
            </label>
            <select
              id="img-orient"
              value={String(options.orientation ?? "auto")}
              onChange={(e) => setOpt("orientation", e.target.value)}
              className={inputCls}
            >
              <option value="auto">Auto (Match Image)</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label htmlFor="img-margin" className={labelCls}>
              Margin
            </label>
            <select
              id="img-margin"
              value={String(options.margin ?? "none")}
              onChange={(e) => setOpt("margin", e.target.value)}
              className={inputCls}
            >
              <option value="none">No Margin (0 pt)</option>
              <option value="small">Small (20 pt)</option>
              <option value="normal">Normal (36 pt)</option>
              <option value="large">Large (54 pt)</option>
            </select>
          </div>
        </div>
      );

    case "word_to_pdf":
    case "excel_to_pdf":
    case "ppt_to_pdf":
      return (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Converts uploaded Office documents into PDF using LibreOffice Headless with an isolated
          temporary profile.
        </p>
      );

    case "html_to_pdf": {
      const sourceMode = String(options._html_source_mode || "url");
      return (
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {[
              { id: "url", label: "Live URL" },
              { id: "raw", label: "Raw HTML Editor" },
              { id: "file", label: "Uploaded HTML File" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOpt("_html_source_mode", tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sourceMode === tab.id
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sourceMode === "url" && (
            <div>
              <label htmlFor="html-url" className={labelCls}>
                Web Page URL
              </label>
              <input
                id="html-url"
                type="url"
                value={String(options.url ?? "")}
                onChange={(e) => setOpt("url", e.target.value)}
                placeholder="https://example.com"
                className={inputCls}
              />
            </div>
          )}

          {sourceMode === "raw" && (
            <div>
              <label htmlFor="html-raw" className={labelCls}>
                HTML Source Code
              </label>
              <textarea
                id="html-raw"
                rows={7}
                value={String(
                  options.html_content ??
                    "<!doctype html>\n<html>\n  <body style='font-family: sans-serif; padding: 32px;'>\n    <h1>OpenPDF Web Document</h1>\n    <p>Rendered via headless Chromium.</p>\n  </body>\n</html>"
                )}
                onChange={(e) => setOpt("html_content", e.target.value)}
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="html-pagesize" className={labelCls}>
                Page Format
              </label>
              <select
                id="html-pagesize"
                value={String(options.page_size ?? "A4")}
                onChange={(e) => setOpt("page_size", e.target.value)}
                className={inputCls}
              >
                <option value="A4">A4</option>
                <option value="Letter">Letter</option>
                <option value="Legal">Legal</option>
              </select>
            </div>
            <div>
              <label htmlFor="html-margin" className={labelCls}>
                Margin
              </label>
              <input
                id="html-margin"
                type="text"
                value={String(options.margin ?? "10mm")}
                onChange={(e) => setOpt("margin", e.target.value)}
                placeholder="10mm"
                className={inputCls}
              />
            </div>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(options.landscape)}
                  onChange={(e) => setOpt("landscape", e.target.checked)}
                  className="h-4 w-4 rounded accent-sky-600"
                />
                Landscape
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={options.print_background !== false}
                  onChange={(e) => setOpt("print_background", e.target.checked)}
                  className="h-4 w-4 rounded accent-sky-600"
                />
                Print backgrounds
              </label>
            </div>
          </div>
        </div>
      );
    }

    case "pdf_to_images":
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="p2i-fmt" className={labelCls}>
                Image Format
              </label>
              <select
                id="p2i-fmt"
                value={String(options.format ?? "png")}
                onChange={(e) => setOpt("format", e.target.value)}
                className={inputCls}
              >
                <option value="png">PNG (Lossless)</option>
                <option value="jpeg">JPEG (Compact)</option>
              </select>
            </div>
            <div>
              <label htmlFor="p2i-dpi" className={labelCls}>
                Resolution (DPI)
              </label>
              <select
                id="p2i-dpi"
                value={Number(options.dpi ?? 150)}
                onChange={(e) => setOpt("dpi", Number(e.target.value))}
                className={inputCls}
              >
                <option value={72}>72 DPI (Screen)</option>
                <option value={150}>150 DPI (Standard)</option>
                <option value={300}>300 DPI (Print)</option>
              </select>
            </div>
            <div>
              <label htmlFor="p2i-pages" className={labelCls}>
                Pages
              </label>
              <input
                id="p2i-pages"
                type="text"
                value={String(options.pages ?? "all")}
                onChange={(e) => setOpt("pages", e.target.value)}
                placeholder="all or 1-3, 5"
                className={inputCls}
              />
            </div>
          </div>

          {String(options.format ?? "png") === "jpeg" && (
            <div>
              <label htmlFor="p2i-quality" className={labelCls}>
                JPEG Quality: {Number(options.quality ?? 90)}%
              </label>
              <input
                id="p2i-quality"
                type="range"
                min={10}
                max={100}
                step={5}
                value={Number(options.quality ?? 90)}
                onChange={(e) => setOpt("quality", Number(e.target.value))}
                className="w-full accent-sky-600"
              />
            </div>
          )}
        </div>
      );

    case "pdf_to_word":
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="p2w-start" className={labelCls}>
              Start Page (optional)
            </label>
            <input
              id="p2w-start"
              type="number"
              min={1}
              value={options.start_page ? Number(options.start_page) : ""}
              onChange={(e) =>
                setOpt("start_page", e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="1"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="p2w-end" className={labelCls}>
              End Page (optional)
            </label>
            <input
              id="p2w-end"
              type="number"
              min={1}
              value={options.end_page ? Number(options.end_page) : ""}
              onChange={(e) =>
                setOpt("end_page", e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="Last page"
              className={inputCls}
            />
          </div>
        </div>
      );

    case "pdf_to_excel":
      return (
        <div className="space-y-2.5">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(options.merge_sheets)}
              onChange={(e) => setOpt("merge_sheets", e.target.checked)}
              className="h-4 w-4 rounded accent-sky-600"
            />
            Combine all extracted tables into a single worksheet
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={options.extract_text_fallback !== false}
              onChange={(e) => setOpt("extract_text_fallback", e.target.checked)}
              className="h-4 w-4 rounded accent-sky-600"
            />
            Fallback to line-by-line text extraction when no table grid is detected
          </label>
        </div>
      );

    case "pdf_to_ppt":
      return (
        <div>
          <label htmlFor="p2p-dpi" className={labelCls}>
            Slide Render DPI
          </label>
          <select
            id="p2p-dpi"
            value={Number(options.dpi ?? 150)}
            onChange={(e) => setOpt("dpi", Number(e.target.value))}
            className={inputCls}
          >
            <option value={100}>100 DPI (Compact)</option>
            <option value={150}>150 DPI (Standard)</option>
            <option value={220}>220 DPI (Crisp)</option>
          </select>
        </div>
      );

    case "pdf_to_pdfa": {
      const conf = String(options.conformance || "2b");
      return (
        <div>
          <span className={labelCls}>ISO PDF/A Conformance Level</span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {[
              { id: "1b", name: "PDF/A-1b", desc: "ISO 19005-1 (strictest compatibility)" },
              { id: "2b", name: "PDF/A-2b", desc: "ISO 19005-2 (transparency & JPEG2000)" },
              { id: "3b", name: "PDF/A-3b", desc: "ISO 19005-3 (allows embedded attachments)" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOpt("conformance", item.id)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  conf === item.id
                    ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/40"
                    : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white">{item.name}</div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.desc}
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    case "rotate":
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <span className={labelCls}>Rotation Angle (Clockwise)</span>
            <div className="grid grid-cols-3 gap-2">
              {[90, 180, 270].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setOpt("angle", deg)}
                  className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                    Number(options.angle ?? 90) === deg
                      ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  {deg}&deg;
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="rotate-pages" className={labelCls}>
              Target Pages
            </label>
            <input
              id="rotate-pages"
              type="text"
              value={String(options.pages ?? "all")}
              onChange={(e) => setOpt("pages", e.target.value)}
              placeholder="all or 1, 3-5"
              className={inputCls}
            />
          </div>
        </div>
      );

    case "crop":
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(["x0", "y0", "x1", "y1"] as const).map((axis, idx) => (
              <div key={axis}>
                <label className={labelCls}>
                  {axis.toUpperCase()} (0..1)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={1}
                  value={cropBox[idx]}
                  onChange={(e) => {
                    const next: NormalizedBox = [...cropBox] as NormalizedBox;
                    next[idx] = Math.max(0, Math.min(1, Number(e.target.value) || 0));
                    onChangeCropBox(next);
                  }}
                  className={inputCls}
                />
              </div>
            ))}
          </div>
          <div>
            <label htmlFor="crop-pages" className={labelCls}>
              Apply Crop To Pages
            </label>
            <input
              id="crop-pages"
              type="text"
              value={String(options.pages ?? "all")}
              onChange={(e) => setOpt("pages", e.target.value)}
              placeholder="all or 1-3"
              className={inputCls}
            />
          </div>
        </div>
      );

    case "watermark": {
      const wType = String(options.type || "text");
      const position = String(options.position || "center");
      const opacity = Number(options.opacity ?? 0.35);
      const rotation = Number(options.rotation ?? 45);
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={labelCls}>Watermark Type</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {["text", "image"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOpt("type", t)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold capitalize ${
                    wType === t
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {wType === "text" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="wm-text" className={labelCls}>
                  Watermark Text
                </label>
                <input
                  id="wm-text"
                  type="text"
                  value={String(options.text ?? "CONFIDENTIAL")}
                  onChange={(e) => setOpt("text", e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="wm-size" className={labelCls}>
                  Font Size (pt)
                </label>
                <input
                  id="wm-size"
                  type="number"
                  min={8}
                  max={200}
                  value={Number(options.font_size ?? 48)}
                  onChange={(e) => setOpt("font_size", Number(e.target.value) || 48)}
                  className={inputCls}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="wm-img-scale" className={labelCls}>
                  Width Scale ({Math.round(Number(options.scale ?? 0.35) * 100)}%)
                </label>
                <input
                  id="wm-img-scale"
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={Number(options.scale ?? 0.35)}
                  onChange={(e) => setOpt("scale", Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 self-end pb-1">
                Upload the PDF first, then add your watermark PNG/JPG as the second file in the
                dropzone above.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className={labelCls}>9-Grid Position</span>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/50">
                {WATERMARK_POSITIONS.map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setOpt("position", pos)}
                    className={`rounded-md py-1.5 text-[10px] font-semibold capitalize transition-colors ${
                      position === pos
                        ? "bg-sky-600 text-white"
                        : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {pos.replace("-", " ")}
                  </button>
                ))}
              </div>
              {wType === "text" && (
                <button
                  type="button"
                  onClick={() => setOpt("position", "tile")}
                  className={`mt-1.5 w-full rounded-lg border py-1 text-xs font-semibold ${
                    position === "tile"
                      ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                      : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  Tile Across Page
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className={labelCls}>Opacity: {Math.round(opacity * 100)}%</label>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpt("opacity", Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>
              <div>
                <label className={labelCls}>Rotation: {rotation}&deg;</label>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={rotation}
                  onChange={(e) => setOpt("rotation", Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label htmlFor="wm-layer" className={labelCls}>
                    Layer
                  </label>
                  <select
                    id="wm-layer"
                    value={String(options.layer ?? "over")}
                    onChange={(e) => setOpt("layer", e.target.value)}
                    className={inputCls}
                  >
                    <option value="over">Over content</option>
                    <option value="under">Under content</option>
                  </select>
                </div>
                {wType === "text" && (
                  <div>
                    <label htmlFor="wm-color" className={labelCls}>
                      Color
                    </label>
                    <input
                      id="wm-color"
                      type="color"
                      value={String(options.color ?? "#64748b")}
                      onChange={(e) => setOpt("color", e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>
              <div>
                <label htmlFor="wm-pages" className={labelCls}>
                  Target Pages
                </label>
                <input
                  id="wm-pages"
                  type="text"
                  value={String(options.pages ?? "all")}
                  onChange={(e) => setOpt("pages", e.target.value)}
                  placeholder="all or 1-3, 5"
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    case "page_numbers": {
      const pos = String(options.position || "bottom-center");
      const currentTemplate = String(options.template ?? "Page {n} of {total}");
      const presetTemplates = ["{n}", "Page {n}", "Page {n} of {total}", "{n} / {total}"];
      const isCustomTemplate = !presetTemplates.includes(currentTemplate);
      return (
        <div className="space-y-4">
          <div>
            <span className={labelCls}>6-Anchor Position</span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/50">
              {PAGE_NUMBER_POSITIONS.map((anchor) => (
                <button
                  key={anchor}
                  type="button"
                  onClick={() => setOpt("position", anchor)}
                  className={`rounded-md py-2 text-[11px] font-semibold capitalize transition-colors ${
                    pos === anchor
                      ? "bg-sky-600 text-white"
                      : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {anchor.replace("-", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pn-template" className={labelCls}>
                Format Template
              </label>
              <select
                id="pn-template"
                value={isCustomTemplate ? "__custom__" : currentTemplate}
                onChange={(e) => {
                  if (e.target.value !== "__custom__") {
                    setOpt("template", e.target.value);
                  }
                }}
                className={inputCls}
              >
                <option value="{n}">1, 2, 3 ({"{n}"})</option>
                <option value="Page {n}">Page 1 (Page {"{n}"})</option>
                <option value="Page {n} of {total}">
                  Page 1 of 10 (Page {"{n}"} of {"{total}"})
                </option>
                <option value="{n} / {total}">
                  1 / 10 ({"{n}"} / {"{total}"})
                </option>
                {isCustomTemplate && <option value="__custom__">Custom template</option>}
              </select>
            </div>
            <div>
              <label htmlFor="pn-custom" className={labelCls}>
                Custom Template String
              </label>
              <input
                id="pn-custom"
                type="text"
                value={currentTemplate}
                onChange={(e) => setOpt("template", e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="pn-start" className={labelCls}>
                Start #
              </label>
              <input
                id="pn-start"
                type="number"
                min={0}
                value={Number(options.start_number ?? 1)}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  setOpt("start_number", Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="pn-from" className={labelCls}>
                From Page
              </label>
              <input
                id="pn-from"
                type="number"
                min={1}
                value={Number(options.from_page ?? 1)}
                onChange={(e) => setOpt("from_page", Math.max(1, Number(e.target.value) || 1))}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="pn-size" className={labelCls}>
                Font Size
              </label>
              <input
                id="pn-size"
                type="number"
                min={6}
                max={48}
                value={Number(options.font_size ?? 11)}
                onChange={(e) => setOpt("font_size", Number(e.target.value) || 11)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="pn-margin" className={labelCls}>
                Margin (pt)
              </label>
              <input
                id="pn-margin"
                type="number"
                min={4}
                max={120}
                value={Number(options.margin ?? 24)}
                onChange={(e) => setOpt("margin", Number(e.target.value) || 24)}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      );
    }

    case "sign":
      return (
        <div className="space-y-4">
          <SignaturePad value={signature} onChange={onChangeSignature} />
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Signature Placements ({signPlacements.length})</span>
            </div>
            {signPlacements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click or drag on the PDF page preview below to place your signature.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {signPlacements.map((pl) => (
                  <li
                    key={pl.id}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs dark:bg-slate-800"
                  >
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      Page {pl.page}: [{pl.box.map((n) => n.toFixed(2)).join(", ")}]
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveSignPlacement(pl.id)}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      );

    case "protect": {
      const permissions = [
        { key: "allow_print", label: "Allow Printing (Draft)" },
        { key: "allow_print_hq", label: "Allow High-Quality Print" },
        { key: "allow_copy", label: "Allow Text / Image Copy" },
        { key: "allow_modify", label: "Allow Document Modification" },
        { key: "allow_annotate", label: "Allow Annotations & Comments" },
        { key: "allow_forms", label: "Allow Form Filling" },
        { key: "allow_assemble", label: "Allow Page Assembly" },
        { key: "allow_accessibility", label: "Allow Accessibility Extraction" },
      ];
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-300">
            <Shield className="h-4 w-4 shrink-0" />
            <span>Encrypts with ISO 32000-2 AES-256 (/AESV3) and enforces permission flags.</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prot-user-pw" className={labelCls}>
                User Password (required to open)
              </label>
              <div className="relative">
                <input
                  id="prot-user-pw"
                  type={showUserPw ? "text" : "password"}
                  value={String(options.user_password ?? "")}
                  onChange={(e) => setOpt("user_password", e.target.value)}
                  placeholder="Enter open password"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowUserPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle user password visibility"
                >
                  {showUserPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="prot-owner-pw" className={labelCls}>
                Owner Password (permissions control)
              </label>
              <div className="relative">
                <input
                  id="prot-owner-pw"
                  type={showOwnerPw ? "text" : "password"}
                  value={String(options.owner_password ?? "")}
                  onChange={(e) => setOpt("owner_password", e.target.value)}
                  placeholder="Optional (defaults to user password)"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowOwnerPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle owner password visibility"
                >
                  {showOwnerPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <span className={labelCls}>Granular Permissions</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {permissions.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(options[perm.key])}
                    onChange={(e) => setOpt(perm.key, e.target.checked)}
                    className="h-4 w-4 rounded accent-sky-600"
                  />
                  {perm.label}
                </label>
              ))}
            </div>
          </div>
        </div>
      );
    }

    case "unlock":
      return (
        <div>
          <label htmlFor="unlock-pw" className={labelCls}>
            Document Password
          </label>
          <div className="relative">
            <input
              id="unlock-pw"
              type={showUnlockPw ? "text" : "password"}
              value={String(options.password ?? "")}
              onChange={(e) => setOpt("password", e.target.value)}
              placeholder="Enter PDF password to decrypt"
              className={`${inputCls} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowUnlockPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Toggle password visibility"
            >
              {showUnlockPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      );

    case "redact": {
      const keywords = Array.isArray(options.keywords)
        ? (options.keywords as string[])
        : [];

      const addKeyword = () => {
        const clean = keywordInput.trim();
        if (!clean) return;
        if (!keywords.includes(clean)) {
          setOpt("keywords", [...keywords, clean]);
        }
        setKeywordInput("");
      };

      return (
        <div className="space-y-4">
          {/* Keyword Redactions */}
          <div>
            <label htmlFor="redact-kw" className={labelCls}>
              Keyword / Pattern Redaction List
            </label>
            <div className="flex gap-2">
              <input
                id="redact-kw"
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addKeyword();
                  }
                }}
                placeholder="Add sensitive word or phrase (e.g. SSN, Confidential)..."
                className={inputCls}
              />
              <button
                type="button"
                onClick={addKeyword}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </div>
            {keywords.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {keywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() =>
                        setOpt(
                          "keywords",
                          keywords.filter((k) => k !== kw)
                        )
                      }
                      className="hover:text-rose-900"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={options.scrub_metadata !== false}
                onChange={(e) => setOpt("scrub_metadata", e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              Scrub PDF metadata &amp; XMP streams
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(options.case_sensitive)}
                onChange={(e) => setOpt("case_sensitive", e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              Case-sensitive keyword matching
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <span>Fill</span>
              <input
                type="color"
                value={String(options.fill_color ?? "#000000")}
                onChange={(e) => setOpt("fill_color", e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border border-slate-300 p-0.5 dark:border-slate-700"
              />
            </label>
          </div>

          {/* Visual Box List */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Drawn Redaction Boxes ({redactions.length})</span>
              {redactions.length > 0 && (
                <button
                  type="button"
                  onClick={onClearRedactions}
                  className="text-rose-600 hover:underline dark:text-rose-400"
                >
                  Clear boxes
                </button>
              )}
            </div>
            {redactions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag over the page preview below to mark rectangular areas for permanent
                redaction.
              </p>
            ) : (
              <ul className="max-h-36 space-y-1 overflow-y-auto">
                {redactions.map((r, i) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs dark:bg-slate-800"
                  >
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      #{i + 1} Page {r.page}: [{r.box.map((n) => n.toFixed(3)).join(", ")}]
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveRedaction(r.id)}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      );
    }

    case "ai_summarize":
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ai-sum-provider" className={labelCls}>
                AI Provider
              </label>
              <select
                id="ai-sum-provider"
                value={String(options.provider ?? "auto")}
                onChange={(e) => setOpt("provider", e.target.value)}
                className={inputCls}
              >
                <option value="auto">Auto (OpenAI / Ollama / Offline TextRank)</option>
                <option value="ollama">Local Ollama</option>
                <option value="openai">OpenAI Compatible API</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-sum-style" className={labelCls}>
                Summary Format
              </label>
              <select
                id="ai-sum-style"
                value={String(options.style ?? "bullet")}
                onChange={(e) => setOpt("style", e.target.value)}
                className={inputCls}
              >
                <option value="bullet">Bullet Points</option>
                <option value="executive">Executive Brief</option>
                <option value="paragraph">Single Paragraph</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-sum-points" className={labelCls}>
                Key Sentences ({Number(options.max_sentences ?? 7)})
              </label>
              <input
                id="ai-sum-points"
                type="range"
                min={3}
                max={20}
                value={Number(options.max_sentences ?? 7)}
                onChange={(e) => setOpt("max_sentences", Number(e.target.value))}
                className="mt-2 w-full accent-sky-600"
              />
            </div>
          </div>

          {String(options.provider ?? "auto") !== "auto" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ai-sum-model" className={labelCls}>
                  Model Name (optional)
                </label>
                <input
                  id="ai-sum-model"
                  type="text"
                  value={String(options.model ?? "")}
                  onChange={(e) => setOpt("model", e.target.value)}
                  placeholder={
                    options.provider === "ollama" ? "llama3.2" : "gpt-4o-mini"
                  }
                  className={inputCls}
                />
              </div>
              {options.provider === "openai" && (
                <div>
                  <label htmlFor="ai-sum-key" className={labelCls}>
                    API Key (optional if env set)
                  </label>
                  <input
                    id="ai-sum-key"
                    type="password"
                    value={String(options.api_key ?? "")}
                    onChange={(e) => setOpt("api_key", e.target.value)}
                    placeholder="sk-..."
                    className={inputCls}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      );

    case "ai_translate":
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ai-tr-provider" className={labelCls}>
                AI Provider
              </label>
              <select
                id="ai-tr-provider"
                value={String(options.provider ?? "auto")}
                onChange={(e) => setOpt("provider", e.target.value)}
                className={inputCls}
              >
                <option value="auto">Auto (OpenAI / Ollama / Offline Fallback)</option>
                <option value="ollama">Local Ollama</option>
                <option value="openai">OpenAI Compatible API</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-tr-src" className={labelCls}>
                Source Language
              </label>
              <input
                id="ai-tr-src"
                type="text"
                value={String(options.source_language ?? "auto")}
                onChange={(e) => setOpt("source_language", e.target.value)}
                placeholder="auto"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="ai-tr-tgt" className={labelCls}>
                Target Language
              </label>
              <select
                id="ai-tr-tgt"
                value={String(options.target_language ?? "Spanish")}
                onChange={(e) => setOpt("target_language", e.target.value)}
                className={inputCls}
              >
                {[
                  "Spanish",
                  "French",
                  "German",
                  "Italian",
                  "Portuguese",
                  "Arabic",
                  "Chinese (Simplified)",
                  "Japanese",
                  "Korean",
                  "Hindi",
                  "Urdu",
                  "English",
                ].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {String(options.provider ?? "auto") !== "auto" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ai-tr-model" className={labelCls}>
                  Model Name (optional)
                </label>
                <input
                  id="ai-tr-model"
                  type="text"
                  value={String(options.model ?? "")}
                  onChange={(e) => setOpt("model", e.target.value)}
                  placeholder={
                    options.provider === "ollama" ? "llama3.2" : "gpt-4o-mini"
                  }
                  className={inputCls}
                />
              </div>
              {options.provider === "openai" && (
                <div>
                  <label htmlFor="ai-tr-key" className={labelCls}>
                    API Key (optional if env set)
                  </label>
                  <input
                    id="ai-tr-key"
                    type="password"
                    value={String(options.api_key ?? "")}
                    onChange={(e) => setOpt("api_key", e.target.value)}
                    placeholder="sk-..."
                    className={inputCls}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      );

    default:
      return null;
  }
};
