import type { StreamEvent, Subscription } from "../types";
import { generate, type Content, type FunctionCall, type Part } from "./gemini";
import { AGENT_PROMPT } from "./prompts";
import {
  calculateSavings,
  cleanQuery,
  searchWeb,
  toolDeclarations,
  type SearchResult,
} from "./tools";

const MAX_ITERATIONS = 8;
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
          const result = await searchWeb(query, signal);
          searches.push(result);
          response = { ...result };
        } catch (error) {
          if (signal.aborted) throw error;
          response = { error: "Search failed" };
        }
      }
    } else if (call.name === "calculate_savings") {
      emit({ type: "status", message: "Calculating savings" });
      const result = calculateSavings(call.args, subscriptions, searches);
      if (!result) invalidReports++;
      response = result ?? { error: "Invalid arguments. Fix and call again." };
    } else {
      response = { error: "Unknown tool" };
    }
    return { functionResponse: { id: call.id, name: call.name, response } };
  }

  try {
    while (iteration < MAX_ITERATIONS && !signal.aborted) {
      iteration++;
      const { content } = await generate(
        {
          systemInstruction: { parts: [{ text: AGENT_PROMPT }] },
          contents,
          tools: [{ functionDeclarations: toolDeclarations }],
        },
        signal,
      );
      const calls = (content?.parts ?? []).flatMap((p) =>
        p.functionCall ? [p.functionCall] : [],
      );
      if (!content || calls.length === 0) return true;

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
      if (invalidReports > 1) return false;
    }
  } catch {
    // Keep whatever was verified before the failure or time limit
    return false;
  }
  return false;
}
