import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  RotateCw,
  Trash2,
} from "lucide-react";
import { previewPdf } from "../api/client";
import type { OrganizePageItem, PreviewPage } from "../types/api";

interface OrganizePageGridProps {
  file: File | null;
  mode: "organize" | "remove_pages" | "extract_pages";
  items: OrganizePageItem[];
  onChangeItems: (next: OrganizePageItem[]) => void;
  selectedPages: number[];
  onChangeSelectedPages: (next: number[]) => void;
  onPageCountChange?: (count: number) => void;
}

export const OrganizePageGrid: React.FC<OrganizePageGridProps> = ({
  file,
  mode,
  items,
  onChangeItems,
  selectedPages,
  onChangeSelectedPages,
  onPageCountChange,
}) => {
  const [previews, setPreviews] = useState<PreviewPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviews([]);
      onChangeItems([]);
      onPageCountChange?.(0);
      return;
    }

    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await previewPdf(file, 72);
        if (cancelled) return;
        setPreviews(res.pages);
        onPageCountChange?.(res.pages.length);
        onChangeItems(
          res.pages.map((p) => ({
            id: `pg-${p.page}`,
            page: p.page,
            rotate: 0,
            deleted: false,
          }))
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load page thumbnails.");
          onPageCountChange?.(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  if (!file) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
        Loading page thumbnails...
      </div>
    );
  }

  if (error || previews.length === 0) {
    return error ? (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        Visual preview unavailable ({error}). You can still enter page numbers in the options panel.
      </div>
    ) : null;
  }

  const previewMap = new Map(previews.map((p) => [p.page, p]));

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChangeItems(copy);
  };

  const rotateItem = (idx: number) => {
    const copy = items.map((it, i) =>
      i === idx ? { ...it, rotate: (it.rotate + 90) % 360 } : it
    );
    onChangeItems(copy);
  };

  const toggleDelete = (idx: number) => {
    const copy = items.map((it, i) =>
      i === idx ? { ...it, deleted: !it.deleted } : it
    );
    onChangeItems(copy);
  };

  const toggleSelectPage = (pageNum: number) => {
    if (selectedPages.includes(pageNum)) {
      onChangeSelectedPages(selectedPages.filter((p) => p !== pageNum));
    } else {
      onChangeSelectedPages([...selectedPages, pageNum].sort((a, b) => a - b));
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
        <span className="font-semibold">
          {mode === "organize" && "Reorder, rotate, or delete pages"}
          {mode === "remove_pages" && "Click pages to mark for removal"}
          {mode === "extract_pages" && "Click pages to select for extraction"}
        </span>
        <span>{previews.length} pages</span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {mode === "organize"
          ? items.map((item, idx) => {
              const prev = previewMap.get(item.page);
              if (!prev) return null;
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className={`flex flex-col rounded-xl border p-2 transition-all ${
                    item.deleted
                      ? "border-rose-300 bg-rose-50/50 opacity-55 dark:border-rose-800 dark:bg-rose-950/30"
                      : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50"
                  }`}
                >
                  <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-950">
                    <img
                      src={`data:image/png;base64,${prev.image_base64}`}
                      alt={`Page ${item.page}`}
                      style={{ transform: `rotate(${item.rotate}deg)` }}
                      className="max-h-full max-w-full object-contain transition-transform"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      P{item.page}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                      title="Move earlier"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => rotateItem(idx)}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                      title="Rotate 90°"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleDelete(idx)}
                      className={`rounded p-1 ${
                        item.deleted
                          ? "bg-rose-600 text-white"
                          : "text-rose-600 hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-950"
                      }`}
                      title={item.deleted ? "Restore page" : "Delete page"}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                      title="Move later"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          : previews.map((prev) => {
              const selected = selectedPages.includes(prev.page);
              return (
                <button
                  key={prev.page}
                  type="button"
                  onClick={() => toggleSelectPage(prev.page)}
                  className={`relative flex flex-col items-center rounded-xl border-2 p-2 transition-all ${
                    selected
                      ? mode === "remove_pages"
                        ? "border-rose-500 bg-rose-50 dark:bg-rose-950/30"
                        : "border-sky-500 bg-sky-50 dark:bg-sky-950/30"
                      : "border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/50"
                  }`}
                >
                  <img
                    src={`data:image/png;base64,${prev.image_base64}`}
                    alt={`Page ${prev.page}`}
                    className="h-28 w-full rounded object-contain bg-white dark:bg-slate-950"
                  />
                  <span className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Page {prev.page}
                  </span>
                  {selected && (
                    <span
                      className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white ${
                        mode === "remove_pages" ? "bg-rose-600" : "bg-sky-600"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
      </div>
    </div>
  );
};
