import type { AuditResult, StreamEvent, Subscription } from "./types";

// Fictional merchants and example.com links only. Replaced by the real agent later.
const subscriptions: Subscription[] = [
  {
    id: "streambox",
    merchant: "StreamBox Premium",
    monthlyPrice: 15.99,
    confidence: "high",
    needsReview: false,
    offer: {
      kind: "student",
      name: "StreamBox Student",
      monthlyPrice: 7.99,
      sourceUrl: "https://example.com/streambox/student",
    },
    cancelUrl: "https://example.com/streambox/cancel",
    annualSavings: 96,
  },
  {
    id: "cloudnest",
    merchant: "CloudNest Storage",
    monthlyPrice: 9.99,
    confidence: "medium",
    needsReview: false,
    offer: {
      kind: "cheaper_plan",
      name: "CloudNest Basic",
      monthlyPrice: 2.99,
      sourceUrl: "https://example.com/cloudnest/plans",
    },
    cancelUrl: "https://example.com/cloudnest/account",
    annualSavings: 84,
  },
  {
    id: "appstore",
    merchant: "APPLE.COM/BILL",
    monthlyPrice: 4.99,
    confidence: "low",
    needsReview: true,
    offer: null,
    cancelUrl: null,
    annualSavings: 0,
  },
];

const result: AuditResult = {
  subscriptions,
  totalAnnualSavings: subscriptions.reduce((sum, s) => sum + s.annualSavings, 0),
  partial: false,
};

export const mockEvents: StreamEvent[] = [
  { type: "status", message: "Reading statement" },
  { type: "status", message: "Found 3 recurring charges" },
  { type: "status", message: "Searching for cheaper plans and student offers" },
  { type: "status", message: "Calculating savings" },
  { type: "result", data: result },
];
