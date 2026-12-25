import { formatUsd } from "@/lib/format";
import type { AuditResult } from "@/lib/types";
import { SubscriptionCard } from "./SubscriptionCard";

export function Results({ result }: { result: AuditResult }) {
  return (
    <section className="space-y-4">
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
