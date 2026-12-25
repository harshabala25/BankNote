import type { StreamEvent } from "../types";
import { extractSubscriptions, UnreadableError } from "./extract";
import { GeminiError } from "./gemini";
import { findCancelPages, researchOffers } from "./loop";
import { totalSavings } from "./tools";

const TIME_LIMIT_MS = 100_000;

function friendlyMessage(error: unknown): string {
  const unreadable =
    "That PDF couldn't be read. It may be password-protected, damaged or not a statement.";
  if (error instanceof UnreadableError) return unreadable;
  if (error instanceof GeminiError) {
    if (error.status === 0) return "The server is missing its Gemini settings.";
    if (error.status === 400) return unreadable;
    if (error.status === 429) {
      return "The AI service is at its limit. Try again in a minute.";
    }
  }
  return "Something went wrong while analyzing. Please try again.";
}

export async function runAudit(
  pdfBase64: string,
  emit: (event: StreamEvent) => void,
  requestSignal: AbortSignal,
): Promise<void> {
  const signal = AbortSignal.any([
    requestSignal,
    AbortSignal.timeout(TIME_LIMIT_MS),
  ]);

  try {
    emit({ type: "status", message: "Reading your statement with Gemini" });
    const subscriptions = await extractSubscriptions(pdfBase64, signal);
    emit({
      type: "status",
      message: `Found ${subscriptions.length} recurring charge(s)`,
    });
    const finished =
      subscriptions.length === 0 ||
      (await researchOffers(subscriptions, emit, signal));
    await findCancelPages(subscriptions, emit, signal);
    emit({
      type: "result",
      data: {
        subscriptions,
        totalAnnualSavings: totalSavings(subscriptions),
        partial: !finished,
      },
    });
  } catch (error) {
    // Status code only: never log statement text or contents
    console.error(
      "Audit failed",
      error instanceof GeminiError ? error.status : "",
    );
    emit({ type: "error", message: friendlyMessage(error) });
  }
}
