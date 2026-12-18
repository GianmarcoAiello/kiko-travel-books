export const GUIDE_STATUSES = [
  "draft",
  "normalizing",
  "needs-itinerary-confirmation",
  "queued",
  "planning",
  "researching",
  "composing",
  "generating-assets",
  "composing-map",
  "rendering",
  "validating",
  "needs-revision",
  "ready",
  "needs-user-input",
  "retrying",
  "failed",
  "cancelled",
] as const;

export type GuideStatus = (typeof GUIDE_STATUSES)[number];
export type GuidePhase = Exclude<GuideStatus, "failed" | "cancelled" | "needs-user-input" | "retrying">;
export type UserAction = { type: "approve-itinerary"; approvalId?: string };
