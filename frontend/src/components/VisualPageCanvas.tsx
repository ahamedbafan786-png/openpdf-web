import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { previewPdf } from "../api/client";
import type {
  NormalizedBox,
  PreviewPage,
  RedactionBox,
  SignaturePlacement,
} from "../types/api";
import { boxToPercentStyle, pixelsToNormalizedBox } from "../utils/geometry";

interface VisualPageCanvasProps {
  file: File | null;
  mode: "redact" | "crop" | "sign";
  // Redact mode props
  redactions?: RedactionBox[];
  onChangeRedactions?: (next: RedactionBox[]) => void;
  // Crop mode props
  cropBox?: NormalizedBox;
  onChangeCropBox?: (next: NormalizedBox) => void;
  // Sign mode props
  signatureImageBase64?: string | null;
  signPlacements?: SignaturePlacement[];
  onChangeSignPlacements?: (next: SignaturePlacement[]) => void;
}

export const VisualPageCanvas: React.FC<VisualPageCanvasProps> = ({
  file,
  mode,
  redactions = [],
  onChangeRedactions,
  cropBox = [0.08, 0.08, 0.92, 0.92],
  onChangeCropBox,
  signatureImageBase64,
  signPlacements = [],
  onChangeSignPlacements,
}) => {
  const [pages, setPages] = useState<PreviewPage[]>([]);
  const [activePage, setActivePage] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragCurrentRef = useRef<{ x: number; y: number } | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const loadPreviews = async (targetFile: File, isCancelled?: () => boolean) => {
    setLoading(true);
    setError(null);
    try {
      const data = await previewPdf(targetFile, 110);
      if (isCancelled?.()) return;
      setPages(data.pages);
      setActivePage(1);
    } catch (err) {
      if (isCancelled?.()) return;
      setError(err instanceof Error ? err.message : "Failed to render PDF preview.");
      setPages([]);
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!file) {
      setPages([]);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    void loadPreviews(file, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [file]);

  const currentPageObj = pages.find((p) => p.page === activePage) || pages[0] || null;

  const getRelativePoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0, w: 1, h: 1 };
    const rect = el.getBoundingClientRect();
    const clientX = Number.isFinite(e.clientX) ? e.clientX : rect.left;
    const clientY = Number.isFinite(e.clientY) ? e.clientY : rect.top;
    return {
      x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, clientY - rect.top)),
      w: rect.width,
      h: rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-box-action]")) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getRelativePoint(e);
    const coords = { x: pt.x, y: pt.y };
    dragStartRef.current = coords;
    dragCurrentRef.current = coords;
    setDragStart(coords);
    setDragCurrent(coords);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const pt = getRelativePoint(e);
    const coords = { x: pt.x, y: pt.y };
    dragCurrentRef.current = coords;
    setDragCurrent(coords);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const startPt = dragStartRef.current;
    const endPt = dragCurrentRef.current;
    dragStartRef.current = null;
    dragCurrentRef.current = null;
    setDragStart(null);
    setDragCurrent(null);

    if (!startPt || !endPt || !stageRef.current) {
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    const box = pixelsToNormalizedBox(
      startPt.x,
      startPt.y,
      endPt.x,
      endPt.y,
      rect.width,
      rect.height,
      mode === "sign" ? 12 : 6
    );

    if (mode === "redact" && box && onChangeRedactions) {
      onChangeRedactions([
        ...redactions,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          page: activePage,
          box,
          unit: "normalized",
        },
      ]);
    } else if (mode === "crop" && box && onChangeCropBox) {
      onChangeCropBox(box);
    } else if (mode === "sign" && onChangeSignPlacements) {
      // Allow single-click placement with sensible default size if user clicked rather than dragged
      let finalBox = box;
      if (!finalBox) {
        const pt = getRelativePoint(e);
        const cx = pt.x / Math.max(1, rect.width);
        const cy = pt.y / Math.max(1, rect.height);
        const halfW = 0.13;
        const halfH = 0.05;
        finalBox = [
          Math.max(0, Math.min(1 - 2 * halfW, cx - halfW)),
          Math.max(0, Math.min(1 - 2 * halfH, cy - halfH)),
          Math.min(1, Math.max(2 * halfW, cx + halfW)),
          Math.min(1, Math.max(2 * halfH, cy + halfH)),
        ];
      }
      const existingOnPage = signPlacements.filter((p) => p.page !== activePage);
      onChangeSignPlacements([
        ...existingOnPage,
        {
          id: `sig-p${activePage}`,
          page: activePage,
          box: finalBox,
          unit: "normalized",
        },
      ]);
    }

    setDragStart(null);
    setDragCurrent(null);
  };

  const liveDraftBox: NormalizedBox | null = (() => {
    if (!dragStart || !dragCurrent || !stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    return pixelsToNormalizedBox(
      dragStart.x,
      dragStart.y,
      dragCurrent.x,
      dragCurrent.y,
      rect.width,
      rect.height,
      3
    );
  })();

  if (!file) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
        Upload a PDF file above to load interactive page previews.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin text-sky-500" />
        <span>Rendering page previews via /api/preview...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <div className="flex items-center justify-between gap-2">
          <span>Preview unavailable: {error}</span>
          <button
            type="button"
            onClick={() => void loadPreviews(file)}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-200/70 px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-200 dark:bg-amber-900 dark:text-amber-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!currentPageObj) return null;

  const pageRedactions = redactions.filter((r) => r.page === activePage);
  const pageSign = signPlacements.find((s) => s.page === activePage);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <MousePointerClick className="h-4 w-4 text-sky-500" />
          <span className="font-medium">
            {mode === "redact" && "Drag rectangles over text/areas to permanently redact"}
            {mode === "crop" && "Drag a rectangle to define the visible crop region"}
            {mode === "sign" && "Click or drag on the page to place your signature"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={activePage <= 1}
            onClick={() => setActivePage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[82px] text-center text-xs font-semibold text-slate-700 dark:text-slate-200">
            Page {activePage} / {pages.length}
          </span>
          <button
            type="button"
            disabled={activePage >= pages.length}
            onClick={() => setActivePage((p) => Math.min(pages.length, p + 1))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Page Stage */}
      <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4 dark:bg-slate-950">
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragStartRef.current = null;
            dragCurrentRef.current = null;
            setDragStart(null);
            setDragCurrent(null);
          }}
          className="relative inline-block max-w-full select-none shadow-lg cursor-crosshair touch-none"
          style={{ maxWidth: "620px" }}
        >
          <img
            src={`data:image/png;base64,${currentPageObj.image_base64}`}
            alt={`PDF Page ${currentPageObj.page}`}
            draggable={false}
            className="block h-auto w-full rounded-sm pointer-events-none"
          />

          {/* Redact boxes */}
          {mode === "redact" &&
            pageRedactions.map((item, idx) => (
              <div
                key={item.id}
                style={boxToPercentStyle(item.box)}
                className="group absolute border-2 border-rose-500 bg-slate-950/70"
              >
                <span className="absolute -top-5 left-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  data-box-action="delete"
                  onClick={() =>
                    onChangeRedactions?.(redactions.filter((r) => r.id !== item.id))
                  }
                  className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-500"
                  title="Remove redaction box"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}

          {/* Crop box */}
          {mode === "crop" && (
            <div
              style={boxToPercentStyle(liveDraftBox || cropBox)}
              className="pointer-events-none absolute border-2 border-sky-500 bg-sky-500/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
            >
              <span className="absolute -top-5 left-0 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                Crop Region
              </span>
            </div>
          )}

          {/* Sign placement */}
          {mode === "sign" && pageSign && (
            <div
              style={boxToPercentStyle(pageSign.box)}
              className="absolute flex items-center justify-center border-2 border-indigo-500 bg-indigo-500/10 p-0.5"
            >
              {signatureImageBase64 ? (
                <img
                  src={signatureImageBase64}
                  alt="Signature placement"
                  className="h-full w-full object-contain pointer-events-none"
                />
              ) : (
                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-200">
                  Signature
                </span>
              )}
              <button
                type="button"
                data-box-action="delete"
                onClick={() =>
                  onChangeSignPlacements?.(
                    signPlacements.filter((s) => s.id !== pageSign.id)
                  )
                }
                className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-500"
                title="Remove placement on this page"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Live drawing rectangle */}
          {liveDraftBox && mode !== "crop" && (
            <div
              style={boxToPercentStyle(liveDraftBox)}
              className={`pointer-events-none absolute border-2 border-dashed ${
                mode === "redact"
                  ? "border-rose-400 bg-rose-500/20"
                  : "border-indigo-400 bg-indigo-500/20"
              }`}
            />
          )}
        </div>
      </div>

      {/* Thumbnail strip for multi-page navigation */}
      {pages.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {pages.map((p) => {
            const boxCount =
              mode === "redact"
                ? redactions.filter((r) => r.page === p.page).length
                : mode === "sign"
                  ? signPlacements.filter((s) => s.page === p.page).length
                  : 0;
            return (
              <button
                key={p.page}
                type="button"
                onClick={() => setActivePage(p.page)}
                className={`relative shrink-0 overflow-hidden rounded-lg border-2 p-1 transition-colors ${
                  p.page === activePage
                    ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-800"
                }`}
              >
                <img
                  src={`data:image/png;base64,${p.image_base64}`}
                  alt={`Thumb ${p.page}`}
                  className="h-16 w-12 object-contain"
                />
                <span className="mt-0.5 block text-center text-[10px] font-medium text-slate-600 dark:text-slate-400">
                  {p.page}
                </span>
                {boxCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {boxCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
