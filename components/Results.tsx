import { formatUsd } from "@/lib/format";
import type { AuditResult } from "@/lib/types";
import { SubscriptionCard } from "./SubscriptionCard";

export function Results({ result }: { result: AuditResult }) {
  if (result.subscriptions.length === 0) {
    return (
      <p className="text-center text-zinc-500">
        No recurring charges found on this statement.
      </p>
    );
  }

  return (
    <section className="space-y-4">
      {result.partial && (
        <p
          role="status"
          className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          Research stopped early, so these results are partial. Try again for a
          fuller check.
        </p>
      )}
      <div className="rounded-xl bg-emerald-50 p-6 text-center dark:bg-emerald-950">
        <h2 className="text-sm">Total annual savings</h2>
        <p className="text-4xl font-bold">
          {formatUsd(result.totalAnnualSavings)}
        </p>
      </div>
      {result.subscriptions.map((subscription) => (
        <SubscriptionCard key={subscription.id} subscription={subscription} />
      ))}
    </section>
  );
}
