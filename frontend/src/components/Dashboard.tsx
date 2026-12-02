import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Combine,
  Crop,
  EyeOff,
  FileCode2,
  FileDiff,
  FileImage,
  FileOutput,
  FileSpreadsheet,
  FileText,
  FileType,
  Hash,
  Images,
  KeyRound,
  Languages,
  Layers,
  Lock,
  Minimize2,
  PenTool,
  Presentation,
  RotateCw,
  ScanText,
  Scissors,
  Search,
  Sparkles,
  Stamp,
  Trash2,
  Unlock,
  Wrench,
} from "lucide-react";
import {
  TOOL_CATEGORIES,
  type CanonicalToolId,
  type ToolCategory,
  type ToolInfo,
} from "../types/api";

interface DashboardProps {
  tools: ToolInfo[];
  backendOnline: boolean;
  onSelectTool: (tool: ToolInfo) => void;
}

const CATEGORY_COLORS: Record<ToolCategory, { badge: string; iconBg: string }> = {
  Organize: {
    badge: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
    iconBg: "bg-sky-500/10 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400",
  },
  Optimize: {
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    iconBg: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
  "Convert to PDF": {
    badge: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    iconBg: "bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400",
  },
  "Convert from PDF": {
    badge: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
    iconBg: "bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400",
  },
  Edit: {
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    iconBg: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
  },
  Security: {
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
    iconBg: "bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400",
  },
  "AI Tools": {
    badge: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    iconBg: "bg-cyan-500/10 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400",
  },
};

export function getToolIcon(id: CanonicalToolId): React.ReactNode {
  const cls = "h-5 w-5";
  switch (id) {
    case "merge":
      return <Combine className={cls} />;
    case "split":
      return <Scissors className={cls} />;
    case "organize":
      return <Layers className={cls} />;
    case "remove_pages":
      return <Trash2 className={cls} />;
    case "extract_pages":
      return <FileOutput className={cls} />;
    case "compress":
      return <Minimize2 className={cls} />;
    case "repair":
      return <Wrench className={cls} />;
    case "ocr":
      return <ScanText className={cls} />;
    case "images_to_pdf":
      return <Images className={cls} />;
    case "word_to_pdf":
      return <FileText className={cls} />;
    case "excel_to_pdf":
      return <FileSpreadsheet className={cls} />;
    case "ppt_to_pdf":
      return <Presentation className={cls} />;
    case "html_to_pdf":
      return <FileCode2 className={cls} />;
    case "pdf_to_images":
      return <FileImage className={cls} />;
    case "pdf_to_word":
      return <FileType className={cls} />;
    case "pdf_to_excel":
      return <FileSpreadsheet className={cls} />;
    case "pdf_to_ppt":
      return <Presentation className={cls} />;
    case "pdf_to_pdfa":
      return <Archive className={cls} />;
    case "rotate":
      return <RotateCw className={cls} />;
    case "crop":
      return <Crop className={cls} />;
    case "watermark":
      return <Stamp className={cls} />;
    case "page_numbers":
      return <Hash className={cls} />;
    case "sign":
      return <PenTool className={cls} />;
    case "compare":
      return <FileDiff className={cls} />;
    case "protect":
      return <Lock className={cls} />;
    case "unlock":
      return <Unlock className={cls} />;
    case "redact":
      return <EyeOff className={cls} />;
    case "ai_summarize":
      return <Sparkles className={cls} />;
    case "ai_translate":
      return <Languages className={cls} />;
    default:
      return <KeyRound className={cls} />;
  }
}

export const Dashboard: React.FC<DashboardProps> = ({
  tools,
  backendOnline,
  onSelectTool,
}) => {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<ToolCategory | "All">("All");

  const readyCount = useMemo(() => tools.filter((t) => t.ready).length, [tools]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tools.filter((tool) => {
      if (activeCategory !== "All" && tool.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q) ||
        tool.engine.toLowerCase().includes(q) ||
        tool.id.toLowerCase().includes(q)
      );
    });
  }, [tools, query, activeCategory]);

  const grouped = useMemo(() => {
    const categoriesToShow =
      activeCategory === "All" ? TOOL_CATEGORIES : [activeCategory];
    return categoriesToShow
      .map((cat) => ({
        category: cat,
        items: filteredTools.filter((t) => t.category === cat),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredTools, activeCategory]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {!backendOnline && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Backend API not reachable on /api</p>
            <p className="text-xs opacity-90">
              Showing offline tool catalog. Start the FastAPI backend on port 8000 to process
              documents, render previews, and detect installed binaries.
            </p>
          </div>
        </div>
      )}

      {/* Hero & Search */}
      <section className="mb-8 rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-sky-50/60 p-6 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {readyCount} / {tools.length} tools ready locally
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Every PDF tool you need, running under your control.
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 sm:text-base">
              Merge, split, compress, visually redact, sign, compare diffs, convert Office files,
              and summarize or translate with local or cloud AI.
            </p>
          </div>

          <div className="w-full lg:max-w-sm">
            <label htmlFor="tool-search" className="sr-only">
              Search PDF tools
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="tool-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 29 tools (e.g. redact, compress, OCR)..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory("All")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeCategory === "All"
                ? "bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            All ({tools.length})
          </button>
          {TOOL_CATEGORIES.map((cat) => {
            const count = tools.filter((t) => t.category === cat).length;
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Tool Grid Grouped by Category */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            No tools matched &ldquo;{query}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveCategory("All");
            }}
            className="mt-3 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-10">
          {grouped.map(({ category, items }) => {
            const styles = CATEGORY_COLORS[category];
            return (
              <section key={category}>
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {category}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles.badge}`}
                    >
                      {items.length}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {items.map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => onSelectTool(tool)}
                      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-sky-500/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500/70"
                    >
                      <div>
                        <div className="mb-3.5 flex items-start justify-between gap-2">
                          <div
                            className={`flex h-11 w-11 items-center justify-center rounded-xl ${styles.iconBg}`}
                          >
                            {getToolIcon(tool.id)}
                          </div>

                          {tool.ready ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Ready
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                              title={`Missing dependencies: ${tool.missing_dependencies.join(", ")}`}
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[165px]">
                                Docker / Binary Required: {tool.missing_dependencies.join(", ")}
                              </span>
                            </span>
                          )}
                        </div>

                        <h3 className="text-base font-semibold text-slate-900 group-hover:text-sky-600 dark:text-white dark:group-hover:text-sky-400">
                          {tool.name}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {tool.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <span className="truncate font-mono">{tool.engine}</span>
                        {tool.accepts_multiple && (
                          <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Multi-file
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
