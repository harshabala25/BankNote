import type { Confidence, Subscription } from "../types";
import { generate, textOf } from "./gemini";
import { EXTRACT_PROMPT } from "./prompts";

const responseSchema = {
  type: "object",
  properties: {
    readable: { type: "boolean" },
    charges: {
      type: "array",
      items: {
        type: "object",
        properties: {
          merchant: { type: "string" },
          amount: { type: "number" },
          billingPeriod: { type: "string", enum: ["monthly", "yearly"] },
          occurrences: { type: "integer" },
          needsReview: { type: "boolean" },
        },
        required: [
          "merchant",
          "amount",
          "billingPeriod",
          "occurrences",
          "needsReview",
        ],
      },
    },
  },
  required: ["readable", "charges"],
};

interface Charge {
  merchant: string;
  amount: number;
  billingPeriod: "monthly" | "yearly";
  occurrences: number;
  needsReview: boolean;
}

export class UnreadableError extends Error {}

function isCharge(value: unknown): value is Charge {
  const c = value as Partial<Charge> | null;
  return (
    typeof c?.merchant === "string" &&
    c.merchant.trim() !== "" &&
    typeof c.amount === "number" &&
    c.amount > 0 &&
    (c.billingPeriod === "monthly" || c.billingPeriod === "yearly") &&
    typeof c.occurrences === "number" &&
    typeof c.needsReview === "boolean"
  );
}

function parse(text: string): { readable: boolean; charges: Charge[] } | null {
  try {
    const data = JSON.parse(text) as { readable?: unknown; charges?: unknown };
    if (typeof data.readable !== "boolean") return null;
    if (!Array.isArray(data.charges) || !data.charges.every(isCharge)) {
      return null;
    }
    return { readable: data.readable, charges: data.charges };
  } catch {
    return null;
  }
}

/** One charge in one statement isn't proof that it recurs */
function confidenceOf(charge: Charge): Confidence {
  if (charge.needsReview) return "low";
  return charge.occurrences > 1 ? "high" : "medium";
}

export async function extractSubscriptions(
  pdfBase64: string,
  signal: AbortSignal,
): Promise<Subscription[]> {
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: "application/pdf", data: pdfBase64 } },
          { text: EXTRACT_PROMPT },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema,
    },
  };

  let data = parse(textOf(await generate(body, signal)));
  data ??= parse(textOf(await generate(body, signal)));
  if (!data) throw new Error("Invalid extraction response");
  if (!data.readable) throw new UnreadableError();

  return data.charges.map((charge, i) => {
    const monthly =
      charge.billingPeriod === "yearly" ? charge.amount / 12 : charge.amount;
    return {
      id: `sub-${i + 1}`,
      merchant: charge.merchant.trim(),
      monthlyPrice: Math.round(monthly * 100) / 100,
      confidence: confidenceOf(charge),
      needsReview: charge.needsReview,
      offer: null,
      cancelUrl: null,
      annualSavings: 0,
    };
  });
}
