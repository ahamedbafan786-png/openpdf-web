import type {
  CanonicalToolId,
  CompareResponse,
  JobCreateResponse,
  JobStatusResponse,
  PreviewResponse,
  ToolsResponse,
} from "../types/api";

const API_BASE = "/api";

async function extractErrorMessage(res: Response): Promise<string> {
  const fallback = `Request failed (${res.status} ${res.statusText})`;
  try {
    const text = await res.text();
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text) as { detail?: string; error?: string; message?: string };
      return parsed.detail || parsed.error || parsed.message || text;
    } catch {
      return text;
    }
  } catch {
    return fallback;
  }
}

export async function fetchTools(): Promise<ToolsResponse> {
  const res = await fetch(`${API_BASE}/tools`);
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res));
  }
  return (await res.json()) as ToolsResponse;
}

export async function createJob(
  tool: CanonicalToolId,
  files: File[],
  options: Record<string, unknown>
): Promise<JobCreateResponse> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  form.append("options", JSON.stringify(options));

  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(tool)}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res));
  }
  return (await res.json()) as JobCreateResponse;
}

export async function fetchJobStatus(jobId: string): Promise<JobStatusResponse> {
  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res));
  }
  return (await res.json()) as JobStatusResponse;
}

export function getJobDownloadUrl(jobId: string): string {
  return `${API_BASE}/jobs/${encodeURIComponent(jobId)}/download`;
}

export async function previewPdf(file: File, dpi = 110): Promise<PreviewResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("dpi", String(dpi));

  const res = await fetch(`${API_BASE}/preview`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res));
  }
  return (await res.json()) as PreviewResponse;
}

export async function comparePdfs(
  fileA: File,
  fileB: File,
  dpi = 100
): Promise<CompareResponse> {
  const form = new FormData();
  form.append("file_a", fileA);
  form.append("file_b", fileB);
  form.append("dpi", String(dpi));

  const res = await fetch(`${API_BASE}/compare`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res));
  }
  return (await res.json()) as CompareResponse;
}
