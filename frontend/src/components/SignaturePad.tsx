import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenTool, Type, Undo2, Upload } from "lucide-react";

export interface SignatureValue {
  mode: "draw" | "type" | "upload";
  imageBase64: string | null;
  signatureText: string;
}

interface SignaturePadProps {
  value: SignatureValue;
  onChange: (next: SignatureValue) => void;
}

interface Stroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

const INK_COLORS = [
  { label: "Navy", hex: "#0f235f" },
  { label: "Black", hex: "#111827" },
  { label: "Royal Blue", hex: "#1d4ed8" },
  { label: "Crimson", hex: "#b91c1c" },
];

export const SignaturePad: React.FC<SignaturePadProps> = ({ value, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<Stroke | null>(null);
  const [inkColor, setInkColor] = useState<string>("#0f235f");
  const [lineWidth, setLineWidth] = useState<number>(3);
  const [drawnPng, setDrawnPng] = useState<string | null>(null);
  const [uploadedPng, setUploadedPng] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  const redrawCanvas = (allStrokes: Stroke[], current: Stroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drawOne = (s: Stroke) => {
      if (s.points.length === 0) return;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, s.width / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length - 1; i += 1) {
        const midX = (s.points[i].x + s.points[i + 1].x) / 2;
        const midY = (s.points[i].y + s.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    };

    for (const s of allStrokes) drawOne(s);
    if (current) drawOne(current);
  };

  useEffect(() => {
    if (value.mode === "draw") {
      redrawCanvas(strokes, activeStroke);
    }
  }, [strokes, activeStroke, value.mode]);

  const exportCanvasPng = (updatedStrokes: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    redrawCanvas(updatedStrokes, null);
    if (updatedStrokes.length === 0) {
      setDrawnPng(null);
      onChange({ ...value, mode: "draw", imageBase64: null });
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    setDrawnPng(dataUrl);
    onChange({ ...value, mode: "draw", imageBase64: dataUrl });
  };

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPointerCoords(e);
    setActiveStroke({ color: inkColor, width: lineWidth, points: [pt] });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    const pt = getPointerCoords(e);
    setActiveStroke((prev) =>
      prev ? { ...prev, points: [...prev.points, pt] } : null
    );
  };

  const handlePointerUp = () => {
    if (!activeStroke) return;
    const next = [...strokes, activeStroke];
    setStrokes(next);
    setActiveStroke(null);
    exportCanvasPng(next);
  };

  const handleUndo = () => {
    const next = strokes.slice(0, -1);
    setStrokes(next);
    exportCanvasPng(next);
  };

  const handleClear = () => {
    setStrokes([]);
    setActiveStroke(null);
    exportCanvasPng([]);
  };

  const handleUploadImage = (file: File | undefined) => {
    if (!file) return;
    setUploadedName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      setUploadedPng(result);
      onChange({ ...value, mode: "upload", imageBase64: result });
    };
    reader.readAsDataURL(file);
  };

  const renderTypedSignaturePng = (text: string, color: string): string | null => {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const offscreen = document.createElement("canvas");
    offscreen.width = 640;
    offscreen.height = 180;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, offscreen.width, offscreen.height);
    ctx.fillStyle = color;
    ctx.font = 'italic 64px "Georgia", "Times New Roman", serif';
    ctx.textBaseline = "middle";
    ctx.fillText(trimmed, 24, 92, 592);
    return offscreen.toDataURL("image/png");
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Signature Source
        </span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => onChange({ ...value, mode: "draw", imageBase64: drawnPng })}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              value.mode === "draw"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Draw
          </button>
          <button
            type="button"
            onClick={() => {
              const png = renderTypedSignaturePng(value.signatureText, inkColor);
              onChange({ ...value, mode: "type", imageBase64: png });
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              value.mode === "type"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            Type
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...value, mode: "upload", imageBase64: uploadedPng })}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              value.mode === "upload"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload
          </button>
        </div>
      </div>

      {value.mode === "draw" && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Ink:</span>
              {INK_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setInkColor(c.hex)}
                  title={c.label}
                  className={`h-5 w-5 rounded-full border-2 transition-transform ${
                    inkColor === c.hex
                      ? "scale-110 border-sky-500"
                      : "border-slate-300 dark:border-slate-600"
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <label className="ml-2 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span>Stroke</span>
                <input
                  type="range"
                  min={1}
                  max={7}
                  value={lineWidth}
                  onChange={(e) => setLineWidth(Number(e.target.value))}
                  className="w-16 accent-sky-600"
                />
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={strokes.length === 0}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={strokes.length === 0}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="checkerboard relative overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700">
            <canvas
              ref={canvasRef}
              width={600}
              height={180}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block h-40 w-full cursor-crosshair touch-none"
            />
            {strokes.length === 0 && !activeStroke && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-400">
                Sign here with mouse, stylus, or touch (transparent PNG)
              </div>
            )}
          </div>
        </div>
      )}

      {value.mode === "type" && (
        <div className="space-y-2.5">
          <input
            type="text"
            value={value.signatureText}
            onChange={(e) => {
              const txt = e.target.value;
              const png = renderTypedSignaturePng(txt, inkColor);
              onChange({
                mode: "type",
                signatureText: txt,
                imageBase64: png,
              });
            }}
            placeholder="Type your full name or initials..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {value.imageBase64 && (
            <div className="checkerboard flex h-24 items-center justify-center rounded-xl border border-slate-200 p-2 dark:border-slate-700">
              <img
                src={value.imageBase64}
                alt="Typed signature preview"
                className="max-h-full object-contain"
              />
            </div>
          )}
        </div>
      )}

      {value.mode === "upload" && (
        <div className="space-y-2.5">
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            onChange={(e) => handleUploadImage(e.target.files?.[0])}
            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sky-700 hover:file:bg-sky-100 dark:text-slate-300 dark:file:bg-sky-950 dark:file:text-sky-300"
          />
          {value.imageBase64 && (
            <div className="space-y-1.5">
              {uploadedName && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Loaded: <span className="font-medium">{uploadedName}</span>
                </p>
              )}
              <div className="checkerboard flex h-28 items-center justify-center rounded-xl border border-slate-200 p-2 dark:border-slate-700">
                <img
                  src={value.imageBase64}
                  alt="Uploaded signature preview"
                  className="max-h-full object-contain"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
