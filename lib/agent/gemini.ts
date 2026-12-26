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
  // Comma-separated: later models take over when one is busy or out of quota
  const models = (process.env.GEMINI_MODEL ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  if (!key || models.length === 0) {
    throw new GeminiError("Gemini is not configured", 0);
  }

  let status = 503;
  for (const model of [...models, ...models]) {
    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
        },
      );
    } catch (error) {
      if (signal.aborted) throw error;
      status = 503;
      continue;
    }
    if (response.ok) {
      const data = (await response.json()) as { candidates?: Candidate[] };
      const candidate = data.candidates?.[0];
      if (!candidate) throw new GeminiError("Gemini returned nothing", 502);
      return candidate;
    }
    status = response.status;
    if (![429, 500, 503].includes(status)) break;
  }
  throw new GeminiError("Gemini request failed", status);
}

export function textOf(candidate: Candidate): string {
  return (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
}
