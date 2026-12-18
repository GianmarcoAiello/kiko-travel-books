import { describe, expect, it } from "vitest";
import { invalidateDependents } from "@/application/services/dependency-service";
import type { ArtifactManifest } from "@/domain/artifacts";

const artifact = (id: string, dependencyIds?: string[]): ArtifactManifest => ({ id, ownerId: "user", jobId: "job", kind: id, storageKey: id, contentType: "application/json", size: 1, status: "available", idempotencyKey: id, createdAt: "", updatedAt: "", ...(dependencyIds ? { dependencyIds } : {}) });

describe("partial regeneration dependency graph", () => {
  it("propagates itinerary invalidation through plan, map, and content", () => {
    const artifacts = [artifact("guide-plan-b", ["approved-itinerary-b"]), artifact("map-brief-b", ["guide-plan-b"]), artifact("content-b", ["guide-plan-b"]), artifact("content-a", ["guide-plan-a"])];
    expect(invalidateDependents("approved-itinerary-b", artifacts)).toEqual(["guide-plan-b", "map-brief-b", "content-b"]);
  });
  it("reuses unaffected artifact references", () => {
    const artifacts = [artifact("content-a", ["guide-plan-a"]), artifact("content-b", ["guide-plan-b"])];
    expect(invalidateDependents("guide-plan-b", artifacts)).toEqual(["content-b"]);
    expect(artifacts.find(a => a.id === "content-a")?.status).toBe("available");
  });
});
