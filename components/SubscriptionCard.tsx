import { formatUsd } from "@/lib/format";
import type { Subscription } from "@/lib/types";

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-emerald-700 underline dark:text-emerald-400"
    >
      {label}
    </a>
  );
}

export function SubscriptionCard({
  subscription,
}: {
  subscription: Subscription;
}) {
  const { merchant, monthlyPrice, confidence, needsReview, offer, cancelUrl } =
    subscription;

  return (
    <article className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 font-semibold break-words">{merchant}</h3>
        <p className="whitespace-nowrap">{formatUsd(monthlyPrice)}/mo</p>
      </div>
      <p className="text-sm text-zinc-500">Confidence: {confidence}</p>
      {needsReview && (
        <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
          Needs your review
        </p>
      )}
      {offer ? (
        <div className="mt-3">
          <p>
            {offer.kind === "student" ? "Student perk" : "Alternative"}:{" "}
            {offer.name},{" "}
            {offer.monthlyPrice === null
              ? "price unverified"
              : `${formatUsd(offer.monthlyPrice)}/mo`}
          </p>
          {offer.kind === "student" && (
            <p className="text-sm text-zinc-500">Eligibility required</p>
          )}
          <p className="font-medium">
            {offer.monthlyPrice === null
              ? "Not counted in savings"
              : `Saves ${formatUsd(subscription.annualSavings)}/year`}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-zinc-500">No verified alternative</p>
      )}
      <div className="mt-3 flex gap-4 text-sm">
        {offer?.sourceUrl && (
          <ExternalLink href={offer.sourceUrl} label="Source" />
        )}
        {cancelUrl && <ExternalLink href={cancelUrl} label="Cancel or switch" />}
      </div>
    </article>
  );
}
