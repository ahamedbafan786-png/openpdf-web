import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileDiff,
  Layers,
  Loader2,
} from "lucide-react";
import { comparePdfs } from "../api/client";
import type { CompareResponse } from "../types/api";
import { FileDropzone } from "./FileDropzone";

export const CompareViewer: React.FC = () => {
  const [filesA, setFilesA] = useState<File[]>([]);
  const [filesB, setFilesB] = useState<File[]>([]);
  const [dpi, setDpi] = useState<number>(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);
  const [activePage, setActivePage] = useState(1);
  const [viewMode, setViewMode] = useState<"side-by-side" | "overlay">("side-by-side");
  const [showUnified, setShowUnified] = useState(false);

  const fileA = filesA[0] || null;
  const fileB = filesB[0] || null;

  const handleCompare = async () => {
    if (!fileA || !fileB) return;
    setLoading(true);
    setError(null);
    try {
      const res = await comparePdfs(fileA, fileB, dpi);
      setResult(res);
      setActivePage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compare PDFs.");
    } finally {
      setLoading(false);
    }
  };

  const totalPages = result
    ? Math.max(result.page_diffs_base64.length, result.text_diff.length, 1)
    : 0;
  const visualPage = result?.page_diffs_base64.find((p) => p.page === activePage);
  const textPage = result?.text_diff.find((p) => p.page === activePage);

  return (
    <div className="space-y-6">
      {/* Dual Dropzones */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Document A (Baseline)
          </h3>
          <FileDropzone
            files={filesA}
            onChange={(f) => {
              setFilesA(f);
              setResult(null);
            }}
            acceptsMultiple={false}
            acceptedExtensions={[".pdf"]}
            label="Drop original PDF (File A)"
            compact
          />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Document B (Revised)
          </h3>
          <FileDropzone
            files={filesB}
            onChange={(f) => {
              setFilesB(f);
              setResult(null);
            }}
            acceptsMultiple={false}
            acceptedExtensions={[".pdf"]}
            label="Drop revised PDF (File B)"
            compact
          />
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          <span>Render DPI</span>
          <select
            value={dpi}
            onChange={(e) => setDpi(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={72}>72 DPI (Fast)</option>
            <option value={100}>100 DPI (Balanced)</option>
            <option value={150}>150 DPI (High Detail)</option>
          </select>
        </label>

        <button
          type="button"
          disabled={!fileA || !fileB || loading}
          onClick={handleCompare}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Comparing PDFs...
            </>
          ) : (
            <>
              <FileDiff className="h-4 w-4" />
              Compare Documents
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          {/* Summary & View Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3">
              {result.identical ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Documents are identical
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <FileDiff className="h-4 w-4" />
                  Differences detected
                </span>
              )}

              <span className="text-xs text-slate-600 dark:text-slate-400">
                File A: <strong>{result.page_count_a}</strong> pg &bull; File B:{" "}
                <strong>{result.page_count_b}</strong> pg
              </span>

              {visualPage && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    visualPage.diff_percent > 0
                      ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  Page {activePage} pixel diff: {visualPage.diff_percent.toFixed(2)}%
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode("side-by-side")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "side-by-side"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  Side-by-Side
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("overlay")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "overlay"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Diff Overlay
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Previous compared page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[80px] text-center text-xs font-semibold">
                  Page {activePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={activePage >= totalPages}
                  onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Next compared page"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Visual Diff Section */}
          {visualPage && (
            <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-950">
              {viewMode === "side-by-side" ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl bg-white p-2 shadow-sm dark:bg-slate-900">
                    <div className="mb-1.5 px-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Document A — Page {activePage}
                    </div>
                    <img
                      src={`data:image/png;base64,${visualPage.image_a_base64}`}
                      alt={`Document A page ${activePage}`}
                      className="w-full rounded border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div className="rounded-xl bg-white p-2 shadow-sm dark:bg-slate-900">
                    <div className="mb-1.5 px-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Document B — Page {activePage}
                    </div>
                    <img
                      src={`data:image/png;base64,${visualPage.image_b_base64}`}
                      alt={`Document B page ${activePage}`}
                      className="w-full rounded border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                </div>
              ) : (
                <div className="mx-auto max-w-2xl rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span>Visual Pixel Diff Overlay (Red = Changed Pixels)</span>
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-600 dark:text-rose-400">
                      {visualPage.diff_percent.toFixed(2)}% changed
                    </span>
                  </div>
                  <img
                    src={`data:image/png;base64,${visualPage.diff_overlay_base64}`}
                    alt={`Diff overlay page ${activePage}`}
                    className="w-full rounded border border-slate-200 dark:border-slate-800"
                  />
                </div>
              )}
            </div>
          )}

          {/* Word-Level Text Diff Section */}
          {textPage && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Word-Level Text Diff (Page {activePage})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowUnified((v) => !v)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {showUnified ? "Show Word Highlights" : "Show Unified Diff"}
                </button>
              </div>

              {showUnified ? (
                <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-200">
                  {textPage.unified_diff || "No line-level text differences on this page."}
                </pre>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm leading-relaxed dark:border-slate-800 dark:bg-slate-950">
                  {textPage.changes.length === 0 ? (
                    <span className="text-xs text-slate-500">No extractable text on this page.</span>
                  ) : (
                    textPage.changes.map((chg, idx) => {
                      if (chg.type === "equal") {
                        return (
                          <span key={idx} className="text-slate-700 dark:text-slate-300">
                            {chg.text_a}{" "}
                          </span>
                        );
                      }
                      if (chg.type === "delete") {
                        return (
                          <React.Fragment key={idx}>
                            <del className="mx-0.5 rounded bg-rose-500/20 px-1 text-rose-700 line-through dark:text-rose-300">
                              {chg.text_a}
                            </del>{" "}
                          </React.Fragment>
                        );
                      }
                      if (chg.type === "insert") {
                        return (
                          <React.Fragment key={idx}>
                            <ins className="mx-0.5 rounded bg-emerald-500/20 px-1 text-emerald-700 no-underline dark:text-emerald-300">
                              {chg.text_b}
                            </ins>{" "}
                          </React.Fragment>
                        );
                      }
                      return (
                        <span key={idx} className="mx-0.5">
                          {chg.text_a && (
                            <del className="mr-1 rounded bg-rose-500/20 px-1 text-rose-700 line-through dark:text-rose-300">
                              {chg.text_a}
                            </del>
                          )}
                          {chg.text_b && (
                            <ins className="rounded bg-emerald-500/20 px-1 text-emerald-700 no-underline dark:text-emerald-300">
                              {chg.text_b}
                            </ins>
                          )}{" "}
                        </span>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
