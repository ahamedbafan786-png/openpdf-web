import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Moon,
  RefreshCw,
  Sun,
  XCircle,
} from "lucide-react";
import type { BinariesMap, ToolInfo } from "../types/api";
import { isBinaryInstalled } from "../utils/geometry";

interface HeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  selectedTool: ToolInfo | null;
  onBackToDashboard: () => void;
  binaries: BinariesMap;
  backendOnline: boolean;
  loadingCatalog: boolean;
  onRefreshCatalog: () => void;
}

const BINARY_LABELS: Record<string, string> = {
  soffice: "LibreOffice",
  gs: "Ghostscript",
  qpdf: "QPDF",
  mutool: "MuPDF Tools",
  tesseract: "Tesseract OCR",
  chromium: "Chromium",
};

export const Header: React.FC<HeaderProps> = ({
  darkMode,
  onToggleDarkMode,
  selectedTool,
  onBackToDashboard,
  binaries,
  backendOnline,
  loadingCatalog,
  onRefreshCatalog,
}) => {
  const [showBinaries, setShowBinaries] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showBinaries) return;
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowBinaries(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowBinaries(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showBinaries]);

  const binaryEntries = Object.keys(BINARY_LABELS).map((key) => ({
    key,
    label: BINARY_LABELS[key],
    installed: isBinaryInstalled(binaries[key]),
    path:
      typeof binaries[key] === "object" && binaries[key] !== null
        ? (binaries[key] as { path?: string | null }).path
        : undefined,
  }));

  const installedCount = binaryEntries.filter((b) => b.installed).length;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          {selectedTool ? (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">All Tools</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onBackToDashboard}
            className="flex items-center gap-2.5 text-left group focus:outline-none"
          >
            {/* Clean-room OpenPDF Web geometric mark */}
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm shadow-sky-500/20">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-5 w-5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="8" y1="13" x2="16" y2="13" />
                <line x1="8" y1="17" x2="13" y2="17" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  OpenPDF <span className="text-sky-600 dark:text-sky-400">Web</span>
                </span>
                {selectedTool && (
                  <span className="hidden md:inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {selectedTool.name}
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400">
                Local-first PDF &amp; document workbench
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div ref={popoverRef} className="relative">
            <button
              type="button"
              onClick={() => setShowBinaries((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
              title="Inspect backend engine & binary readiness"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              <Cpu className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span className="hidden md:inline">
                {backendOnline
                  ? `Engines: ${installedCount}/${binaryEntries.length} binaries`
                  : "Backend offline"}
              </span>
            </button>

            {showBinaries && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50">
                <div className="mb-2.5 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Host Binary Status
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {backendOnline
                        ? "Live detection from /api/tools"
                        : "Backend unreachable on /api"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshCatalog}
                    disabled={loadingCatalog}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    title="Refresh tool catalog"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingCatalog ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {binaryEntries.map((bin) => (
                    <div
                      key={bin.key}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-800/70"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {bin.label}{" "}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({bin.key})
                          </span>
                        </div>
                        {bin.path && (
                          <div className="truncate font-mono text-[10px] text-slate-400">
                            {bin.path}
                          </div>
                        )}
                      </div>
                      {bin.installed ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Ready
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          <XCircle className="h-3 w-3" />
                          Missing
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            title={darkMode ? "Light mode" : "Dark mode"}
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
