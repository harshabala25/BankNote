import type { StreamEvent } from "./types";

/** Uploads a statement and calls onEvent for each event as it arrives */
export async function analyzeStatement(
  file: File,
  onEvent: (event: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch("/api/analyze", {
    method: "POST",
    body,
    signal,
  });

  if (!response.ok || !response.body) {
    // Rejected uploads come back as a single error event
    onEvent((await response.json()) as StreamEvent);
    return;
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line) as StreamEvent;
      finished ||= event.type !== "status";
      onEvent(event);
    }
  }

  if (!finished) throw new Error("Stream ended early");
}
