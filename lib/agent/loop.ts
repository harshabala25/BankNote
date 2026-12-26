import type { StreamEvent, Subscription } from "../types";
import {
  GeminiError,
  generate,
  type Content,
  type FunctionCall,
  type Part,
} from "./gemini";
import { AGENT_PROMPT } from "./prompts";
import {
  calculateSavings,
  cleanQuery,
  isOfficial,
  toolDeclarations,
} from "./tools";
import { SearchError, tavilySearch, type SearchResult } from "./search";

const MAX_ITERATIONS = 5;
const MAX_SEARCHES = 20;

/**
 * Researches offers and writes them onto the subscriptions.
 * Returns false if a limit or failure stopped it before finishing.
 */
export async function researchOffers(
  subscriptions: Subscription[],
  emit: (event: StreamEvent) => void,
  signal: AbortSignal,
): Promise<boolean> {
  const list = subscriptions.map(({ id, merchant, monthlyPrice }) => ({
    id,
    merchant,
    monthlyPrice,
  }));
  const contents: Content[] = [
    { role: "user", parts: [{ text: JSON.stringify(list) }] },
  ];
  const searches: SearchResult[] = [];
  let searchCount = 0;
  let invalidReports = 0;
  let searchDown = false;
  let reported = false;
  let mustReport = false;
  let iteration = 0;

  async function runTool(call: FunctionCall): Promise<Part> {
    let response: Record<string, unknown>;
    if (call.name === "search_web") {
      const query = cleanQuery(String(call.args?.query ?? ""));
      if (!query || searchCount >= MAX_SEARCHES) {
        response = { error: "No search run. Report what you have." };
      } else {
        searchCount++;
        emit({ type: "status", message: `Searching: ${query}` });
        try {
          const result = await tavilySearch(query, signal);
          searches.push(result);
          response = { ...result };
        } catch (error) {
          if (signal.aborted) throw error;
          searchDown ||= error instanceof SearchError && error.unavailable;
          response = { error: "Search failed" };
        }
      }
    } else if (call.name === "calculate_savings") {
      emit({ type: "status", message: "Calculating savings" });
      const result = calculateSavings(call.args, subscriptions, searches);
      if (result) reported = true;
      else invalidReports++;
      response = result ?? { error: "Invalid arguments. Fix and call again." };
    } else {
      response = { error: "Unknown tool" };
    }
    return { functionResponse: { id: call.id, name: call.name, response } };
  }

  try {
    while (iteration < MAX_ITERATIONS && !signal.aborted) {
      iteration++;
      // Force searches first, and a report before the limit is reached
      mustReport ||= iteration >= MAX_ITERATIONS - 1;
      const forcedTool = mustReport
        ? "calculate_savings"
        : iteration === 1
          ? "search_web"
          : null;
      const { content } = await generate(
        {
          systemInstruction: { parts: [{ text: AGENT_PROMPT }] },
          contents,
          tools: [{ functionDeclarations: toolDeclarations }],
          ...(forcedTool && {
            toolConfig: {
              functionCallingConfig: {
                mode: "ANY",
                allowedFunctionNames: [forcedTool],
              },
            },
          }),
        },
        signal,
      );
      const calls = (content?.parts ?? []).flatMap((p) =>
        p.functionCall ? [p.functionCall] : [],
      );
      if (!content || calls.length === 0) {
        if (mustReport) return false;
        mustReport = true;
        continue;
      }

      // Sent back unchanged: it carries thought signatures
      contents.push(content);
      const parts: Part[] = [];
      // Searches run together; reports run after their results are in
      parts.push(
        ...(await Promise.all(
          calls.filter((c) => c.name === "search_web").map(runTool),
        )),
      );
      for (const call of calls.filter((c) => c.name !== "search_web")) {
        parts.push(await runTool(call));
      }
      contents.push({ role: "user", parts });
      if (searchDown) {
        emit({
          type: "status",
          message: "Web search is unavailable, so prices can't be verified",
        });
        return false;
      }
      if (invalidReports > 1) return false;
      if (reported) return true;
    }
  } catch (error) {
    // Status code only: never log statement text or contents
    console.error(
      "Research stopped",
      error instanceof GeminiError ? error.status : "",
    );
    // Keep whatever was verified before the failure or time limit
    return false;
  }
  return false;
}

/** Fills in missing cancellation pages, from the merchant's own site only */
export async function findCancelPages(
  subscriptions: Subscription[],
  emit: (event: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const missing = subscriptions.filter((s) => !s.cancelUrl);
  if (missing.length === 0) return;
  emit({ type: "status", message: "Finding official cancellation pages" });
  await Promise.all(
    missing.map(async (subscription) => {
      const name = cleanQuery(subscription.merchant);
      try {
        const { sources } = await tavilySearch(
          `${name} how to cancel subscription official help page`,
          signal,
        );
        subscription.cancelUrl =
          sources.find(
            ({ url, title }) =>
              /cancel/i.test(url + title) &&
              isOfficial(url, subscription.merchant),
          )?.url ?? null;
      } catch {
        // The card simply shows no cancellation link
      }
    }),
  );
}
