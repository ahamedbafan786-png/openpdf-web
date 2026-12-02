import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { getJobDownloadUrl } from "../api/client";
import type { JobStatusResponse } from "../types/api";
import { formatBytes } from "../utils/geometry";

interface JobProgressCardProps {
  job: JobStatusResponse;
  onReset: () => void;
}

export const JobProgressCard: React.FC<JobProgressCardProps> = ({ job, onReset }) => {
  const [copied, setCopied] = useState(false);

  const isDone = job.status === "completed";
  const isFailed = job.status === "failed";
  const isRunning = job.status === "queued" || job.status === "running";

  const origSize = job.metadata?.original_size ?? 0;
  const outSize = job.metadata?.output_size ?? 0;
  const savedPct =
    origSize > 0 && outSize > 0 && outSize < origSize
      ? (((origSize - outSize) / origSize) * 100).toFixed(1)
      : null;

  const textOutput = job.metadata?.summary_text || job.metadata?.translated_text || null;

  const handleCopy = async () => {
    if (!textOutput) return;
    try {
      await navigator.clipboard.writeText(textOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isRunning && <Loader2 className="h-5 w-5 animate-spin text-sky-500" />}
          {isDone && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
          {isFailed && <AlertCircle className="h-5 w-5 text-rose-500" />}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isRunning && `Processing job (${job.status})...`}
              {isDone && "Processing complete"}
              {isFailed && "Job failed"}
            </h3>
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Job ID: {job.job_id}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Run
        </button>
      </div>

      {/* Progress Bar */}
      <div className="mt-4">
        <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
          <span>Progress</span>
          <span>{Math.min(100, Math.max(0, job.progress))}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isFailed
                ? "bg-rose-500"
                : isDone
                  ? "bg-emerald-500"
                  : "bg-sky-500"
            }`}
            style={{ width: `${Math.min(100, Math.max(4, job.progress))}%` }}
          />
        </div>
      </div>

      {/* Error box */}
      {isFailed && job.error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200">
          {job.error}
        </div>
      )}

      {/* Completed metadata & download */}
      {isDone && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {job.metadata?.filename && (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Output File</div>
                <div className="mt-0.5 truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {job.metadata.filename}
                </div>
              </div>
            )}
            {origSize > 0 && (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Original Size</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {formatBytes(origSize)}
                </div>
              </div>
            )}
            {outSize > 0 && (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Output Size</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <span>{formatBytes(outSize)}</span>
                  {savedPct && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                      -{savedPct}%
                    </span>
                  )}
                </div>
              </div>
            )}
            {job.metadata?.pages > 0 && (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Pages</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {job.metadata.pages}
                </div>
              </div>
            )}
          </div>

          {job.metadata?.notes && (
            <p className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              {job.metadata.notes}
            </p>
          )}

          {textOutput && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {job.metadata?.summary_text ? "Summary Output" : "Translation Output"}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy text
                    </>
                  )}
                </button>
              </div>
              <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap p-4 font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {textOutput}
              </pre>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={job.result_url || getJobDownloadUrl(job.job_id)}
              download={job.metadata?.filename || undefined}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors"
            >
              <Download className="h-4 w-4" />
              Download Result
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
