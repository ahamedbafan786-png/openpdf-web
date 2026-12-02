import React, { useRef, useState } from "react";
import { ArrowDown, ArrowUp, File as FileIcon, Trash2, UploadCloud } from "lucide-react";
import { formatBytes } from "../utils/geometry";

interface FileDropzoneProps {
  files: File[];
  onChange: (files: File[]) => void;
  acceptsMultiple: boolean;
  acceptedExtensions: string[];
  label?: string;
  helperText?: string;
  compact?: boolean;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  files,
  onChange,
  acceptsMultiple,
  acceptedExtensions,
  label,
  helperText,
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const acceptAttr = acceptedExtensions.join(",");

  const filterValidFiles = (incoming: File[]): File[] => {
    if (acceptedExtensions.length === 0) return incoming;
    const lowerExts = acceptedExtensions.map((e) => e.toLowerCase());
    const valid: File[] = [];
    const rejected: string[] = [];

    for (const f of incoming) {
      const nameLower = f.name.toLowerCase();
      const ok = lowerExts.some((ext) => nameLower.endsWith(ext));
      if (ok) {
        valid.push(f);
      } else {
        rejected.push(f.name);
      }
    }

    if (rejected.length > 0) {
      setErrorMsg(
        `Unsupported file type for: ${rejected.join(", ")}. Expected ${acceptedExtensions.join(", ")}.`
      );
    } else {
      setErrorMsg(null);
    }
    return valid;
  };

  const handleIncoming = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = filterValidFiles(Array.from(fileList));
    if (incoming.length === 0) return;

    if (acceptsMultiple) {
      onChange([...files, ...incoming]);
    } else {
      onChange([incoming[0]]);
    }
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const copy = [...files];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChange(copy);
  };

  const removeFile = (index: number) => {
    const copy = files.filter((_, i) => i !== index);
    onChange(copy);
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleIncoming(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed transition-colors ${
          compact ? "p-5" : "p-8"
        } ${
          dragging
            ? "border-sky-500 bg-sky-50/70 dark:bg-sky-950/30"
            : "border-slate-300 bg-slate-50/60 hover:border-sky-400 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-sky-500/70 dark:hover:bg-slate-900"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={acceptsMultiple}
          accept={acceptAttr}
          className="hidden"
          onChange={(e) => {
            handleIncoming(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
          <UploadCloud className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {label ||
            (acceptsMultiple
              ? "Drop files here or click to browse"
              : "Drop a file here or click to browse")}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {helperText ||
            `Accepted: ${acceptedExtensions.join(", ")}${
              acceptsMultiple ? " (multiple files supported)" : ""
            }`}
        </p>
      </div>

      {errorMsg && (
        <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {files.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <span>
              Selected {files.length} file{files.length > 1 ? "s" : ""}
            </span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-rose-600 hover:underline dark:text-rose-400"
            >
              Clear all
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map((f, idx) => (
              <li
                key={`${f.name}-${f.size}-${idx}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {acceptsMultiple ? idx + 1 : <FileIcon className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {f.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatBytes(f.size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {acceptsMultiple && files.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => moveFile(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${f.name} up`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                        title="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveFile(idx, 1)}
                        disabled={idx === files.length - 1}
                        aria-label={`Move ${f.name} down`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                        title="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${f.name}`}
                    className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                    title="Remove file"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
