export interface FunctionCall {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface Part {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: FunctionCall;
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
}

export interface Content {
  role: "user" | "model";
  parts: Part[];
}

export interface Candidate {
  content?: Content;
  groundingMetadata?: {
    groundingChunks?: { web?: { uri?: string; title?: string } }[];
  };
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function generate(
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<Candidate> {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new GeminiError("Gemini is not configured", 0);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal,
    });
    if (response.ok) {
      const data = (await response.json()) as { candidates?: Candidate[] };
      const candidate = data.candidates?.[0];
      if (!candidate) throw new GeminiError("Gemini returned nothing", 502);
      return candidate;
    }
    // One retry for busy or rate-limited responses
    if (attempt > 0 || ![429, 500, 503].includes(response.status)) {
      throw new GeminiError("Gemini request failed", response.status);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export function textOf(candidate: Candidate): string {
  return (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
}
