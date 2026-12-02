import type { NormalizedBox } from "../types/api";

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function roundNorm(value: number): number {
  return Math.round(clamp01(value) * 10000) / 10000;
}

/**
 * Convert two pointer coordinates in pixel space relative to a container of
 * (width, height) into a normalized [x0, y0, x1, y1] box (0..1 from top-left).
 * Returns null if the box is smaller than minPixelSize on either axis.
 */
export function pixelsToNormalizedBox(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  containerWidth: number,
  containerHeight: number,
  minPixelSize = 6
): NormalizedBox | null {
  if (containerWidth <= 0 || containerHeight <= 0) {
    return null;
  }

  const clampedStartX = Math.max(0, Math.min(containerWidth, startX));
  const clampedStartY = Math.max(0, Math.min(containerHeight, startY));
  const clampedEndX = Math.max(0, Math.min(containerWidth, endX));
  const clampedEndY = Math.max(0, Math.min(containerHeight, endY));

  const px0 = Math.min(clampedStartX, clampedEndX);
  const py0 = Math.min(clampedStartY, clampedEndY);
  const px1 = Math.max(clampedStartX, clampedEndX);
  const py1 = Math.max(clampedStartY, clampedEndY);

  if (px1 - px0 < minPixelSize || py1 - py0 < minPixelSize) {
    return null;
  }

  return [
    roundNorm(px0 / containerWidth),
    roundNorm(py0 / containerHeight),
    roundNorm(px1 / containerWidth),
    roundNorm(py1 / containerHeight),
  ];
}

export function normalizeBox(box: NormalizedBox): NormalizedBox {
  const x0 = roundNorm(Math.min(box[0], box[2]));
  const y0 = roundNorm(Math.min(box[1], box[3]));
  const x1 = roundNorm(Math.max(box[0], box[2]));
  const y1 = roundNorm(Math.max(box[1], box[3]));
  return [x0, y0, x1, y1];
}

export function boxToPercentStyle(box: NormalizedBox): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  const [x0, y0, x1, y1] = normalizeBox(box);
  return {
    left: `${(x0 * 100).toFixed(3)}%`,
    top: `${(y0 * 100).toFixed(3)}%`,
    width: `${((x1 - x0) * 100).toFixed(3)}%`,
    height: `${((y1 - y0) * 100).toFixed(3)}%`,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatPageSelection(pages: number[]): string {
  if (pages.length === 0) return "";
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(", ");
}

/**
 * Parse a 1-based page specification string (e.g. "1-3, 5, end") into sorted
 * unique 1-based page numbers bounded to [1, totalPages].
 * Returns [] for empty/all/invalid-only specs.
 */
export function parsePageSelection(spec: string, totalPages: number): number[] {
  if (!spec || totalPages <= 0) return [];
  const trimmed = spec.trim().toLowerCase();
  if (!trimmed || trimmed === "all") return [];

  const result = new Set<number>();
  for (const rawPart of trimmed.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    if (part.includes("-")) {
      const [rawStart, rawEnd] = part.split("-", 2).map((s) => s.trim());
      const start =
        rawStart === "" || rawStart === "start" ? 1 : Number.parseInt(rawStart, 10);
      const end =
        rawEnd === "" || rawEnd === "end" || rawEnd === "last"
          ? totalPages
          : Number.parseInt(rawEnd, 10);
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 1 && end <= totalPages && start <= end) {
        for (let p = start; p <= end; p += 1) {
          result.add(p);
        }
      }
    } else {
      const p =
        part === "end" || part === "last" ? totalPages : Number.parseInt(part, 10);
      if (Number.isFinite(p) && p >= 1 && p <= totalPages) {
        result.add(p);
      }
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export function isBinaryInstalled(
  entry: { installed: boolean; path?: string | null } | boolean | undefined
): boolean {
  if (typeof entry === "boolean") return entry;
  return Boolean(entry?.installed);
}
