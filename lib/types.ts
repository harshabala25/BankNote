export type Confidence = "high" | "medium" | "low";

export interface Offer {
  kind: "cheaper_plan" | "student";
  name: string;
  /** null when no price could be verified */
  monthlyPrice: number | null;
  /** null when the offer is unverified */
  sourceUrl: string | null;
}

export interface Subscription {
  id: string;
  merchant: string;
  monthlyPrice: number;
  confidence: Confidence;
  needsReview: boolean;
  offer: Offer | null;
  cancelUrl: string | null;
  /** 0 unless the offer price is verified */
  annualSavings: number;
}

export interface AuditResult {
  subscriptions: Subscription[];
  totalAnnualSavings: number;
  /** true when the agent hit a limit before finishing */
  partial: boolean;
}

/** One line of the newline-delimited JSON stream */
export type StreamEvent =
  | { type: "status"; message: string }
  | { type: "result"; data: AuditResult }
  | { type: "error"; message: string };
