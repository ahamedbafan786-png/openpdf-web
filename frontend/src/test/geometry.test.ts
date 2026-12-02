import { describe, expect, it } from "vitest";
import {
  boxToPercentStyle,
  clamp01,
  formatBytes,
  formatPageSelection,
  isBinaryInstalled,
  normalizeBox,
  parsePageSelection,
  pixelsToNormalizedBox,
} from "../utils/geometry";

describe("geometry & formatting utilities", () => {
  it("clamps numbers to [0, 1]", () => {
    expect(clamp01(-0.25)).toBe(0);
    expect(clamp01(1.5)).toBe(1);
    expect(clamp01(0.42)).toBe(0.42);
    expect(clamp01(Number.NaN)).toBe(0);
  });

  it("converts pixel drag rects to normalized [x0, y0, x1, y1] coordinates", () => {
    const box = pixelsToNormalizedBox(50, 100, 250, 300, 500, 1000);
    expect(box).toEqual([0.1, 0.1, 0.5, 0.3]);
  });

  it("handles reversed drag direction and clamps out-of-bounds pixels", () => {
    const box = pixelsToNormalizedBox(600, 900, -20, 100, 500, 1000);
    expect(box).toEqual([0, 0.1, 1, 0.9]);
  });

  it("returns null for tiny accidental clicks or invalid container", () => {
    expect(pixelsToNormalizedBox(10, 10, 12, 12, 500, 500, 6)).toBeNull();
    expect(pixelsToNormalizedBox(10, 10, 100, 100, 0, 500)).toBeNull();
  });

  it("normalizes and converts boxes to percentage CSS styles", () => {
    expect(normalizeBox([0.8, 0.7, 0.2, 0.1])).toEqual([0.2, 0.1, 0.8, 0.7]);
    expect(boxToPercentStyle([0.1, 0.25, 0.6, 0.75])).toEqual({
      left: "10.000%",
      top: "25.000%",
      width: "50.000%",
      height: "50.000%",
    });
  });

  it("formats selected page arrays into compact 1-based range specs", () => {
    expect(formatPageSelection([])).toBe("");
    expect(formatPageSelection([4])).toBe("4");
    expect(formatPageSelection([7, 1, 3, 2, 5, 8, 9, 3])).toBe("1-3, 5, 7-9");
  });

  it("parses page specification strings into sorted 1-based page numbers", () => {
    expect(parsePageSelection("", 5)).toEqual([]);
    expect(parsePageSelection("all", 5)).toEqual([]);
    expect(parsePageSelection("1-3, 5, end", 6)).toEqual([1, 2, 3, 5, 6]);
    expect(parsePageSelection("99, 2, 2", 4)).toEqual([2]);
  });

  it("formats byte counts cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(15 * 1024 * 1024)).toBe("15 MB");
  });

  it("detects binary installed status for both boolean and object shapes", () => {
    expect(isBinaryInstalled(true)).toBe(true);
    expect(isBinaryInstalled(false)).toBe(false);
    expect(isBinaryInstalled({ installed: true, path: "/usr/bin/gs" })).toBe(true);
    expect(isBinaryInstalled({ installed: false, path: null })).toBe(false);
    expect(isBinaryInstalled(undefined)).toBe(false);
  });
});
