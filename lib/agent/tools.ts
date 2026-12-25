import type { Offer, Subscription } from "../types";
import { generate, textOf } from "./gemini";
import { SEARCH_PROMPT } from "./prompts";

export interface SearchResult {
  text: string;
  sources: { url: string; title: string }[];
}

export const toolDeclarations = [
  {
    name: "search_web",
    description: "Search the web. Returns an answer and its source URLs.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Service and plan names only",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "calculate_savings",
    description: "Report researched offers. Returns the annual savings.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              offerKind: { type: "string", enum: ["cheaper_plan", "student"] },
              offerName: { type: "string" },
              offerMonthlyPrice: { type: "number" },
              offerSourceUrl: { type: "string" },
              cancelUrl: { type: "string" },
            },
            required: ["id"],
          },
        },
      },
      required: ["items"],
    },
  },
];

/** Removes anything that looks like an amount or account number */
export function cleanQuery(query: string): string {
  return query
    .replace(/[$€£]\s?\d[\d,.]*/g, "")
    .replace(/\d[\d\s*-]{3,}\d/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
}

/** Grounding links are redirects; show the real page when it can be read */
async function resolveUrl(url: string, signal: AbortSignal): Promise<string> {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    const location = response.headers.get("location");
    return location?.startsWith("https://") ? location : url;
  } catch {
    return url;
  }
}

export async function searchWeb(
  query: string,
  signal: AbortSignal,
): Promise<SearchResult> {
  const candidate = await generate(
    {
      contents: [
        { role: "user", parts: [{ text: SEARCH_PROMPT + cleanQuery(query) }] },
      ],
      tools: [{ googleSearch: {} }],
    },
    signal,
  );
  const chunks = candidate.groundingMetadata?.groundingChunks ?? [];
  const sources = await Promise.all(
    chunks.slice(0, 6).flatMap((chunk) => {
      const uri = chunk.web?.uri;
      if (!uri) return [];
      return resolveUrl(uri, signal).then((url) => ({
        url,
        title: chunk.web?.title ?? "",
      }));
    }),
  );
  return { text: textOf(candidate), sources };
}

interface SavingsItem {
  id: string;
  offerKind?: Offer["kind"];
  offerName?: string;
  offerMonthlyPrice?: number;
  offerSourceUrl?: string;
  cancelUrl?: string;
}

function isItem(value: unknown): value is SavingsItem {
  const item = value as Record<string, unknown> | null;
  if (typeof item?.id !== "string") return false;
  const optionalString = (v: unknown) =>
    v === undefined || typeof v === "string";
  return (
    [item.offerName, item.offerSourceUrl, item.cancelUrl].every(
      optionalString,
    ) &&
    (item.offerKind === undefined ||
      item.offerKind === "student" ||
      item.offerKind === "cheaper_plan") &&
    (item.offerMonthlyPrice === undefined ||
      (typeof item.offerMonthlyPrice === "number" &&
        item.offerMonthlyPrice >= 0))
  );
}

/** True if the price appears in the text of a search that returned this URL */
function isSourced(
  price: number,
  url: string,
  searches: SearchResult[],
): boolean {
  const exact = price.toFixed(2).replace(".", "\\.");
  const whole = Number.isInteger(price) ? `|\\$${price}(?![\\d.])` : "";
  const pattern = new RegExp(`(?<![\\d.])${exact}(?!\\d)${whole}`);
  return searches.some(
    (s) => s.sources.some((x) => x.url === url) && pattern.test(s.text),
  );
}

export function annualSavings(current: number, offer: number): number {
  const cents = Math.round(current * 100) - Math.round(offer * 100);
  return Math.max(0, cents * 12) / 100;
}

export function totalSavings(subscriptions: Subscription[]): number {
  const cents = subscriptions.reduce(
    (sum, s) => sum + Math.round(s.annualSavings * 100),
    0,
  );
  return cents / 100;
}

/**
 * Validates the model's report and applies it to the subscriptions.
 * Returns null if the arguments don't match the schema.
 */
export function calculateSavings(
  args: unknown,
  subscriptions: Subscription[],
  searches: SearchResult[],
): Record<string, unknown> | null {
  const items = (args as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(items) || !items.every(isItem)) return null;

  const known = new Set(searches.flatMap((s) => s.sources.map((x) => x.url)));

  const results = items.flatMap((item) => {
    const subscription = subscriptions.find((s) => s.id === item.id);
    if (!subscription) return [];

    if (item.cancelUrl && known.has(item.cancelUrl)) {
      subscription.cancelUrl = item.cancelUrl;
    }
    if (item.offerKind && item.offerName) {
      const price = item.offerMonthlyPrice;
      const url = item.offerSourceUrl;
      const sourceUrl = url && known.has(url) ? url : null;
      const verified =
        price !== undefined &&
        sourceUrl !== null &&
        isSourced(price, sourceUrl, searches);
      subscription.offer = {
        kind: item.offerKind,
        name: item.offerName,
        monthlyPrice: verified ? price : null,
        sourceUrl,
      };
      subscription.annualSavings = verified
        ? annualSavings(subscription.monthlyPrice, price)
        : 0;
    }
    return [{ id: item.id, annualSavings: subscription.annualSavings }];
  });

  return { results, totalAnnualSavings: totalSavings(subscriptions) };
}
