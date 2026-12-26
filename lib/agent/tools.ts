import type { Offer, Subscription } from "../types";
import type { SearchResult } from "./search";

export const toolDeclarations = [
  {
    name: "search_web",
    description: "Search the web. Returns pages with their URLs and text.",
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
              offerKind: {
                type: "string",
                enum: ["cheaper_plan", "student"],
                nullable: true,
              },
              offerName: { type: "string", nullable: true },
              offerMonthlyPrice: { type: "number", nullable: true },
              offerSourceUrl: { type: "string", nullable: true },
              cancelUrl: { type: "string", nullable: true },
            },
            required: [
              "id",
              "offerKind",
              "offerName",
              "offerMonthlyPrice",
              "offerSourceUrl",
              "cancelUrl",
            ],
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

interface SavingsItem {
  id: string;
  offerKind?: Offer["kind"] | null;
  offerName?: string | null;
  offerMonthlyPrice?: number | null;
  offerSourceUrl?: string | null;
  cancelUrl?: string | null;
}

function isItem(value: unknown): value is SavingsItem {
  const item = value as Record<string, unknown> | null;
  if (typeof item?.id !== "string") return false;
  const optionalString = (v: unknown) =>
    v == null || typeof v === "string";
  return (
    [item.offerName, item.offerSourceUrl, item.cancelUrl].every(
      optionalString,
    ) &&
    (item.offerKind == null ||
      item.offerKind === "student" ||
      item.offerKind === "cheaper_plan") &&
    (item.offerMonthlyPrice == null ||
      (typeof item.offerMonthlyPrice === "number" &&
        item.offerMonthlyPrice >= 0))
  );
}

/**
 * True if the page at this URL states the price, and it is either the
 * merchant's own page or backed up by a second site
 */
function isSourced(
  price: number,
  url: string,
  merchant: string,
  searches: SearchResult[],
): boolean {
  const exact = price.toFixed(2).replace(".", "\\.");
  const whole = Number.isInteger(price) ? `|\\$${price}(?![\\d.])` : "";
  const pattern = new RegExp(`(?<![\\d.])${exact}(?!\\d)${whole}`);
  const name = merchant.toLowerCase().split(/[^a-z0-9]/)[0];
  const pages = searches
    .flatMap((s) => s.sources)
    .filter(
      ({ title, content }) =>
        pattern.test(content) && (title + content).toLowerCase().includes(name),
    );
  if (!pages.some((page) => page.url === url)) return false;
  const sites = new Set(pages.map((page) => new URL(page.url).hostname));
  return isOfficial(url, merchant) || sites.size > 1;
}

/** True if the link is on the merchant's own site, e.g. help.netflix.com */
export function isOfficial(url: string, merchant: string): boolean {
  const domain = new URL(url).hostname.split(".").at(-2) ?? "";
  const name = merchant.toLowerCase().replace(/[^a-z0-9]/g, "");
  return domain.length > 3 && name.startsWith(domain.replace(/-/g, ""));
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

    if (
      item.cancelUrl &&
      known.has(item.cancelUrl) &&
      isOfficial(item.cancelUrl, subscription.merchant)
    ) {
      subscription.cancelUrl = item.cancelUrl;
    }
    const price = item.offerMonthlyPrice;
    const cheaper = price == null || price < subscription.monthlyPrice;
    // An unidentified merchant can't be matched to an offer
    if (
      item.offerKind &&
      item.offerName &&
      cheaper &&
      !subscription.needsReview
    ) {
      const url = item.offerSourceUrl;
      const sourceUrl = url && known.has(url) ? url : null;
      const verified =
        price != null &&
        sourceUrl !== null &&
        isSourced(price, sourceUrl, subscription.merchant, searches);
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
