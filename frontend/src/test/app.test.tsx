import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { FALLBACK_TOOLS } from "../data/fallbackTools";

function mockToolsPayload() {
  return {
    tools: FALLBACK_TOOLS,
    binaries: {
      soffice: { installed: false, path: null },
      gs: { installed: false, path: null },
      qpdf: { installed: false, path: null },
      mutool: { installed: false, path: null },
      tesseract: { installed: false, path: null },
      chromium: { installed: false, path: null },
    },
  };
}

describe("OpenPDF Web UI", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads catalog from /api/tools, displays readiness badges, filters, and toggles dark mode", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockToolsPayload()), { status: 200 })
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/23 \/ 29 tools ready locally/i)).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Docker \/ Binary Required: tesseract, ghostscript/i)
    ).toBeInTheDocument();

    // Filter by Security category
    fireEvent.click(screen.getByRole("button", { name: /Security \(3\)/i }));
    expect(screen.getByText("Redact PDF")).toBeInTheDocument();
    expect(screen.queryByText("Merge PDF")).not.toBeInTheDocument();

    // Search filter
    fireEvent.change(screen.getByPlaceholderText(/Search 29 tools/i), {
      target: { value: "redact" },
    });
    expect(screen.getByText("Redact PDF")).toBeInTheDocument();
    expect(screen.queryByText("Protect PDF")).not.toBeInTheDocument();

    // Dark mode toggle
    const toggleBtn = screen.getByRole("button", { name: /Switch to dark mode/i });
    fireEvent.click(toggleBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("openpdf-web-theme")).toBe("dark");
  });

  it("supports multi-file ordering in Merge PDF dropzone", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockToolsPayload()), { status: 200 })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByText("Merge PDF")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Merge PDF"));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const f1 = new File(["a"], "first.pdf", { type: "application/pdf" });
    const f2 = new File(["bb"], "second.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [f1, f2] } });

    expect(screen.getByText("Selected 2 files")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move second.pdf up" }));

    const listItems = screen.getAllByRole("listitem");
    expect(listItems[0]).toHaveTextContent("second.pdf");
    expect(listItems[1]).toHaveTextContent("first.pdf");

    fireEvent.click(screen.getByRole("button", { name: "Remove first.pdf" }));
    expect(screen.getByText("Selected 1 file")).toBeInTheDocument();
  });

  it("supports HTML to PDF URL/Raw HTML mode without file upload and polls job completion", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/jobs/html_to_pdf" && init?.method === "POST") {
        return new Response(JSON.stringify({ job_id: "job-html-1" }), { status: 200 });
      }
      if (url === "/api/jobs/job-html-1") {
        return new Response(
          JSON.stringify({
            job_id: "job-html-1",
            tool: "html_to_pdf",
            status: "completed",
            progress: 100,
            result_url: "/api/jobs/job-html-1/download",
            metadata: {
              filename: "rendered.pdf",
              content_type: "application/pdf",
              original_size: 0,
              output_size: 24576,
              pages: 2,
              notes: "Rendered HTML to 2-page PDF via headless Chromium.",
            },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("HTML to PDF")).toBeInTheDocument());

    fireEvent.click(screen.getByText("HTML to PDF"));
    fireEvent.click(screen.getByRole("button", { name: /Raw HTML Editor/i }));

    fireEvent.change(screen.getByLabelText(/HTML Source Code/i), {
      target: { value: "<h1>Hello OpenPDF</h1>" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Run HTML to PDF/i }));

    await waitFor(() => {
      expect(screen.getByText("Processing complete")).toBeInTheDocument();
    });

    expect(screen.getByText("rendered.pdf")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Download Result/i })).toHaveAttribute(
      "href",
      "/api/jobs/job-html-1/download"
    );

    const postCall = fetchMock.mock.calls.find(
      ([u, req]) => u === "/api/jobs/html_to_pdf" && req?.method === "POST"
    );
    expect(postCall).toBeTruthy();
    const form = postCall![1]!.body as FormData;
    expect(form.getAll("files")).toHaveLength(0);
    expect(JSON.parse(String(form.get("options")))).toMatchObject({
      html_content: "<h1>Hello OpenPDF</h1>",
      page_size: "A4",
    });
  });

  it("supports Visual Redact Canvas preview, keyword list, and normalized coordinate submission", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/preview") {
        return new Response(
          JSON.stringify({
            page_count: 1,
            pages: [
              {
                page: 1,
                width_pt: 595,
                height_pt: 842,
                image_base64: "iVBORw0KGgo=",
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url === "/api/jobs/redact" && init?.method === "POST") {
        return new Response(JSON.stringify({ job_id: "job-redact-1" }), { status: 200 });
      }
      if (url === "/api/jobs/job-redact-1") {
        return new Response(
          JSON.stringify({
            job_id: "job-redact-1",
            tool: "redact",
            status: "completed",
            progress: 100,
            result_url: "/api/jobs/job-redact-1/download",
            metadata: {
              filename: "secret_redacted.pdf",
              content_type: "application/pdf",
              original_size: 10000,
              output_size: 8000,
              pages: 1,
              notes: "Permanently applied 1 redaction(s) and scrubbed document metadata/XMP.",
            },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Redact PDF")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Redact PDF"));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["%PDF"], "secret.pdf", { type: "application/pdf" })] },
    });

    await waitFor(() => {
      expect(screen.getByAltText("PDF Page 1")).toBeInTheDocument();
    });

    // Add a keyword
    fireEvent.change(screen.getByLabelText(/Keyword \/ Pattern Redaction List/i), {
      target: { value: "CONFIDENTIAL" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("CONFIDENTIAL")).toBeInTheDocument();

    // Draw a box on the visual canvas
    const stageImg = screen.getByAltText("PDF Page 1");
    const stage = stageImg.parentElement as HTMLDivElement;
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 500,
      height: 1000,
      right: 500,
      bottom: 1000,
      toJSON: () => ({}),
    });
    stage.setPointerCapture = vi.fn();

    fireEvent.pointerDown(stage, { clientX: 50, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 250, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 250, clientY: 300, pointerId: 1 });

    expect(screen.getByText("Drawn Redaction Boxes (1)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run Redact PDF/i }));

    await waitFor(() => {
      expect(screen.getByText("Processing complete")).toBeInTheDocument();
    });

    const postCall = fetchMock.mock.calls.find(
      ([u, req]) => u === "/api/jobs/redact" && req?.method === "POST"
    );
    const form = postCall![1]!.body as FormData;
    const sentOpts = JSON.parse(String(form.get("options")));
    expect(sentOpts.unit).toBe("normalized");
    expect(sentOpts.scrub_metadata).toBe(true);
    expect(sentOpts.keywords).toEqual(["CONFIDENTIAL"]);
    expect(sentOpts.redactions).toEqual([
      { page: 1, box: [0.1, 0.1, 0.5, 0.3], unit: "normalized" },
    ]);
  });

  it("displays inline AI summary output and reduction stats", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/jobs/ai_summarize" && init?.method === "POST") {
        return new Response(JSON.stringify({ job_id: "job-ai-1" }), { status: 200 });
      }
      if (url === "/api/jobs/job-ai-1") {
        return new Response(
          JSON.stringify({
            job_id: "job-ai-1",
            tool: "ai_summarize",
            status: "completed",
            progress: 100,
            result_url: "/api/jobs/job-ai-1/download",
            metadata: {
              filename: "report_summary.txt",
              content_type: "text/plain",
              original_size: 20480,
              output_size: 1024,
              pages: 4,
              notes: "Summarized 4 page(s) using provider 'offline_textrank'.",
              summary_text: "• Key finding one.\n• Key finding two.",
            },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("AI Summarize")).toBeInTheDocument());
    fireEvent.click(screen.getByText("AI Summarize"));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["%PDF"], "report.pdf", { type: "application/pdf" })] },
    });

    fireEvent.click(screen.getByRole("button", { name: /Run AI Summarize/i }));

    await waitFor(() => {
      expect(screen.getByText("Summary Output")).toBeInTheDocument();
    });
    expect(screen.getByText(/Key finding one/i)).toBeInTheDocument();
    expect(screen.getByText("-95.0%")).toBeInTheDocument();
  });

  it("renders Side-by-Side Compare Viewer with pixel diff overlay toggle and word diff highlights", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/compare") {
        return new Response(
          JSON.stringify({
            page_count_a: 1,
            page_count_b: 1,
            identical: false,
            text_diff: [
              {
                page: 1,
                changes: [
                  { type: "equal", text_a: "Contract", text_b: "Contract" },
                  { type: "replace", text_a: "2025", text_b: "2026" },
                ],
                unified_diff: "--- a_page_1\n+++ b_page_1\n-Contract 2025\n+Contract 2026",
              },
            ],
            page_diffs_base64: [
              {
                page: 1,
                diff_percent: 3.45,
                image_a_base64: "AAAA",
                image_b_base64: "BBBB",
                diff_overlay_base64: "CCCC",
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Compare PDFs")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Compare PDFs"));

    const inputs = document.querySelectorAll('input[type="file"]');
    expect(inputs.length).toBe(2);

    const fileA = new File(["%PDF-a"], "a.pdf", { type: "application/pdf" });
    const fileB = new File(["%PDF-b"], "b.pdf", { type: "application/pdf" });
    fireEvent.change(inputs[0], { target: { files: [fileA] } });
    fireEvent.change(inputs[1], { target: { files: [fileB] } });

    fireEvent.click(screen.getByRole("button", { name: /Compare Documents/i }));

    await waitFor(() => {
      expect(screen.getByText("Differences detected")).toBeInTheDocument();
    });

    expect(screen.getByText(/Page 1 pixel diff: 3.45%/i)).toBeInTheDocument();
    expect(screen.getByAltText("Document A page 1")).toBeInTheDocument();
    expect(screen.getByAltText("Document B page 1")).toBeInTheDocument();
    expect(screen.getByText("2025")).toBeInTheDocument();
    expect(screen.getByText("2026")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Diff Overlay/i }));
    expect(screen.getByAltText("Diff overlay page 1")).toBeInTheDocument();
  });

  it("handles Sign PDF tab isolation, PDF-first file ordering, and visual placement", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/preview") {
        return new Response(
          JSON.stringify({
            page_count: 1,
            pages: [{ page: 1, width_pt: 595, height_pt: 842, image_base64: "iVBORw0KGgo=" }],
          }),
          { status: 200 }
        );
      }
      if (url === "/api/jobs/sign" && init?.method === "POST") {
        return new Response(JSON.stringify({ job_id: "job-sign-1" }), { status: 200 });
      }
      if (url === "/api/jobs/job-sign-1") {
        return new Response(
          JSON.stringify({
            job_id: "job-sign-1",
            tool: "sign",
            status: "completed",
            progress: 100,
            result_url: "/api/jobs/job-sign-1/download",
            metadata: { filename: "signed.pdf", content_type: "application/pdf", original_size: 100, output_size: 120, pages: 1 },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Sign PDF")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Sign PDF"));

    // Upload image BEFORE pdf in dropzone
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const sigImg = new File(["png"], "sig.png", { type: "image/png" });
    const pdfFile = new File(["%PDF"], "contract.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [sigImg, pdfFile] } });

    await waitFor(() => {
      expect(screen.getByAltText("PDF Page 1")).toBeInTheDocument();
    });

    // Draw a stroke on canvas, test Undo/Clear, then test Type & Upload tab isolation
    const padCanvas = document.querySelector("canvas") as HTMLCanvasElement;
    padCanvas.setPointerCapture = vi.fn();
    fireEvent.pointerDown(padCanvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(padCanvas, { clientX: 50, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(padCanvas, { clientX: 50, clientY: 40, pointerId: 1 });
    expect(screen.getByRole("button", { name: /Undo/i })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Clear$/i }));
    expect(screen.getByRole("button", { name: /Undo/i })).toBeDisabled();

    // Type signature, then switch to Upload and Draw tabs and confirm typed preview does NOT leak
    fireEvent.click(screen.getByRole("button", { name: /^Type$/i }));
    fireEvent.change(screen.getByPlaceholderText(/Type your full name/i), {
      target: { value: "Jane Doe" },
    });
    expect(screen.getByAltText("Typed signature preview")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Upload$/i }));
    expect(screen.queryByAltText("Uploaded signature preview")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Draw$/i }));
    expect(screen.getByText(/Sign here with mouse/i)).toBeInTheDocument();

    // Switch back to Type tab
    fireEvent.click(screen.getByRole("button", { name: /^Type$/i }));

    // Drag signature box on page preview
    const stageImg = screen.getByAltText("PDF Page 1");
    const stage = stageImg.parentElement as HTMLDivElement;
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, width: 500, height: 1000, right: 500, bottom: 1000, toJSON: () => ({}),
    });
    stage.setPointerCapture = vi.fn();
    fireEvent.pointerDown(stage, { clientX: 100, clientY: 800, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 300, clientY: 900, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 300, clientY: 900, pointerId: 1 });

    fireEvent.click(screen.getByRole("button", { name: /Run Sign PDF/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());

    const postCall = fetchMock.mock.calls.find(
      ([u, req]) => u === "/api/jobs/sign" && req?.method === "POST"
    );
    const form = postCall![1]!.body as FormData;
    const sentFiles = form.getAll("files") as File[];
    // PDF must always be sent first (and SignaturePad typed signature shouldn't be overridden by dropzone image)
    expect(sentFiles.map((f) => f.name)).toEqual(["contract.pdf"]);
    const sentOpts = JSON.parse(String(form.get("options")));
    expect(sentOpts.image_base64).toBe("data:image/png;base64,MOCKPNG==");
    expect(sentOpts.placements).toEqual([
      { page: 1, box: [0.2, 0.8, 0.6, 0.9], unit: "normalized" },
    ]);
  });

  it("supports OrganizePageGrid reorder, rotate, delete, and prevents deleting all pages", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/preview") {
        return new Response(
          JSON.stringify({
            page_count: 2,
            pages: [
              { page: 1, width_pt: 595, height_pt: 842, image_base64: "AAA" },
              { page: 2, width_pt: 595, height_pt: 842, image_base64: "BBB" },
            ],
          }),
          { status: 200 }
        );
      }
      if (url === "/api/jobs/organize" && init?.method === "POST") {
        return new Response(JSON.stringify({ job_id: "job-org-1" }), { status: 200 });
      }
      if (url === "/api/jobs/job-org-1") {
        return new Response(
          JSON.stringify({
            job_id: "job-org-1",
            tool: "organize",
            status: "completed",
            progress: 100,
            result_url: "/api/jobs/job-org-1/download",
            metadata: { filename: "doc_organized.pdf", content_type: "application/pdf", original_size: 200, output_size: 180, pages: 1 },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Organize Pages")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Organize Pages"));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["%PDF"], "doc.pdf", { type: "application/pdf" })] },
    });

    await waitFor(() => expect(screen.getByText("2 pages")).toBeInTheDocument());

    // Move page 2 before page 1, rotate it 90deg, delete page 1
    const moveEarlierBtns = screen.getAllByTitle("Move earlier");
    fireEvent.click(moveEarlierBtns[1]);
    const rotateBtns = screen.getAllByTitle("Rotate 90°");
    fireEvent.click(rotateBtns[0]);
    const deleteBtns = screen.getAllByTitle("Delete page");
    fireEvent.click(deleteBtns[1]);

    // If all pages deleted, validation should block
    fireEvent.click(screen.getAllByTitle("Delete page")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Run Organize Pages/i }));
    expect(screen.getByText(/Cannot delete all pages/i)).toBeInTheDocument();

    // Restore first page (originally page 2) and submit
    fireEvent.click(screen.getAllByTitle("Restore page")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Run Organize Pages/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());

    const postCall = fetchMock.mock.calls.find(
      ([u, req]) => u === "/api/jobs/organize" && req?.method === "POST"
    );
    const sentOpts = JSON.parse(String((postCall![1]!.body as FormData).get("options")));
    expect(sentOpts.pages).toEqual([{ page: 2, rotate: 90 }]);
  });

  it("supports Watermark image ordering, Page Numbers start=0, Crop drag, and Protect passwords", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/tools") {
        return new Response(JSON.stringify(mockToolsPayload()), { status: 200 });
      }
      if (url === "/api/preview") {
        return new Response(
          JSON.stringify({
            page_count: 1,
            pages: [{ page: 1, width_pt: 595, height_pt: 842, image_base64: "AAA" }],
          }),
          { status: 200 }
        );
      }
      if (url.startsWith("/api/jobs/") && init?.method === "POST") {
        const toolName = url.split("/").pop();
        return new Response(JSON.stringify({ job_id: `job-${toolName}` }), { status: 200 });
      }
      if (url.startsWith("/api/jobs/job-")) {
        return new Response(
          JSON.stringify({
            job_id: url.split("/").pop(),
            tool: "test",
            status: "completed",
            progress: 100,
            result_url: `${url}/download`,
            metadata: { filename: "out.pdf", content_type: "application/pdf", original_size: 100, output_size: 90, pages: 1 },
            error: null,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Page Numbers")).toBeInTheDocument());

    // 1. Page Numbers: allow start_number = 0
    fireEvent.click(screen.getByText("Page Numbers"));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["%PDF"], "n.pdf", { type: "application/pdf" })] },
    });
    fireEvent.change(screen.getByLabelText(/Start #/i), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /Run Page Numbers/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());
    const pnPost = fetchMock.mock.calls.find(([u, r]) => u === "/api/jobs/page_numbers" && r?.method === "POST");
    expect(JSON.parse(String((pnPost![1]!.body as FormData).get("options"))).start_number).toBe(0);

    // 2. Watermark PDF: image uploaded before PDF gets reordered PDF-first
    fireEvent.click(screen.getByRole("button", { name: /All Tools/i }));
    fireEvent.click(screen.getByText("Watermark PDF"));
    fireEvent.click(screen.getByRole("button", { name: "image" }));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: {
        files: [
          new File(["png"], "logo.png", { type: "image/png" }),
          new File(["%PDF"], "doc.pdf", { type: "application/pdf" }),
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run Watermark PDF/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());
    const wmPost = fetchMock.mock.calls.find(([u, r]) => u === "/api/jobs/watermark" && r?.method === "POST");
    const wmFiles = (wmPost![1]!.body as FormData).getAll("files") as File[];
    expect(wmFiles.map((f) => f.name)).toEqual(["doc.pdf", "logo.png"]);

    // 3. Crop PDF drag selection
    fireEvent.click(screen.getByRole("button", { name: /All Tools/i }));
    fireEvent.click(screen.getByText("Crop PDF"));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["%PDF"], "c.pdf", { type: "application/pdf" })] },
    });
    await waitFor(() => expect(screen.getByAltText("PDF Page 1")).toBeInTheDocument());
    const cropStage = screen.getByAltText("PDF Page 1").parentElement as HTMLDivElement;
    vi.spyOn(cropStage, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, width: 400, height: 800, right: 400, bottom: 800, toJSON: () => ({}),
    });
    cropStage.setPointerCapture = vi.fn();
    fireEvent.pointerDown(cropStage, { clientX: 40, clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(cropStage, { clientX: 360, clientY: 720, pointerId: 1 });
    fireEvent.pointerUp(cropStage, { clientX: 360, clientY: 720, pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: /Run Crop PDF/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());
    const cropPost = fetchMock.mock.calls.find(([u, r]) => u === "/api/jobs/crop" && r?.method === "POST");
    expect(JSON.parse(String((cropPost![1]!.body as FormData).get("options")))).toMatchObject({
      unit: "normalized",
      box: [0.1, 0.1, 0.9, 0.9],
    });

    // 4. Protect PDF validation & submission
    fireEvent.click(screen.getByRole("button", { name: /All Tools/i }));
    fireEvent.click(screen.getByText("Protect PDF"));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["%PDF"], "p.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run Protect PDF/i }));
    expect(screen.getByText(/Provide a user password or owner password/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/User Password \(required to open\)/i), { target: { value: "secret123" } });
    fireEvent.click(screen.getByLabelText(/Allow Text \/ Image Copy/i));
    fireEvent.click(screen.getByRole("button", { name: /Run Protect PDF/i }));
    await waitFor(() => expect(screen.getByText("Processing complete")).toBeInTheDocument());
    const protPost = fetchMock.mock.calls.find(([u, r]) => u === "/api/jobs/protect" && r?.method === "POST");
    expect(JSON.parse(String((protPost![1]!.body as FormData).get("options")))).toMatchObject({
      user_password: "secret123",
      allow_copy: true,
    });
  });
});
