import { describe, expect, it } from "vitest";
import type { GuideRequest } from "@/domain/contracts";
import type { GuideJob, JobEvent } from "@/domain/guide-job";
import { transitionJob } from "@/domain/guide-job";

const request = { schemaVersion: "v1", id: "request-1", collection: "kiko-travel-books", destination: "Japan", language: "it", ageBand: "6-8", format: "A4", activityProfile: "standard", tripDuration: 3, trip: { days: 3, stops: [{ id: "tokyo", label: "Tokyo", kind: "city", day: 1 }], relationships: [] }, editorialFocus: ["cities"] } as GuideRequest;
const jobAt = (status: GuideJob["status"]): GuideJob => ({ id: "job-1", ownerId: "owner-1", request, status, phase: status === "failed" || status === "cancelled" || status === "needs-user-input" || status === "retrying" ? "draft" : status, version: 0, createdAt: "now", updatedAt: "now" });

describe("guide job transitions", () => {
  it("allows a confirmed itinerary to enter queued", () => expect(transitionJob(jobAt("needs-itinerary-confirmation"), { type: "itinerary.confirmed" }).status).toBe("queued"));
  it("rejects a ready job from returning to planning", () => expect(() => transitionJob(jobAt("ready"), { type: "planning.started" })).toThrow("invalid transition"));
  it.each<[GuideJob["status"], JobEvent]>([["draft", { type: "normalization.started" }], ["queued", { type: "planning.started" }], ["planning", { type: "researching.started" }], ["researching", { type: "composition.started" }], ["composing", { type: "assets.started" }], ["generating-assets", { type: "map.started" }], ["composing-map", { type: "rendering.started" }], ["rendering", { type: "validation.started" }], ["validating", { type: "job.ready" }]])("follows the planned technical lifecycle", (status, event) => expect(() => transitionJob(jobAt(status), event)).not.toThrow());
});
