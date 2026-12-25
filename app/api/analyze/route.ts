import { MAX_PDF_BYTES, TOO_LARGE_MESSAGE } from "@/lib/limits";
import { runAudit } from "@/lib/agent/run";
import type { StreamEvent } from "@/lib/types";

// Room for the multipart headers around the file itself
const MAX_BODY_BYTES = MAX_PDF_BYTES + 64 * 1024;

function fail(message: string, status: number): Response {
  const event: StreamEvent = { type: "error", message };
  return Response.json(event, { status });
}

export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return fail(TOO_LARGE_MESSAGE, 413);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return fail("The upload couldn't be read. Please try again.", 400);
  }

  if (!(file instanceof File)) return fail("Choose a PDF to upload.", 400);
  if (file.size === 0) return fail("That file is empty.", 400);
  if (file.size > MAX_PDF_BYTES) return fail(TOO_LARGE_MESSAGE, 413);

  // Check the file's first bytes: names and MIME types can be wrong
  const header = await file.slice(0, 5).text();
  if (header !== "%PDF-") {
    return fail("That isn't a PDF. Upload a PDF statement.", 415);
  }

  const pdfBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: StreamEvent) => {
        if (request.signal.aborted) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      await runAudit(pdfBase64, emit, request.signal);
      if (!request.signal.aborted) controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
