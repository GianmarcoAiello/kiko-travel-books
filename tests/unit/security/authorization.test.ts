import { describe, expect, it } from "vitest";
import { OwnerAuthorizationPolicy } from "@/application/policies/authorization-policy";
import type { GuideJob } from "@/domain/guide-job";
import type { ArtifactManifest } from "@/domain/artifacts";

const job = (ownerId: string, status: GuideJob["status"] = "ready") => ({ id: "job-1", ownerId, status, phase: "ready", version: 1, request: {} as GuideJob["request"], createdAt: "", updatedAt: "" }) as GuideJob;
const artifact = (overrides: Partial<ArtifactManifest> = {}): ArtifactManifest => ({ id: "pdf-1", jobId: "job-1", ownerId: "user-a", kind: "pdf", storageKey: "must-not-be-client-derived", contentType: "application/pdf", size: 1, idempotencyKey: "pdf", status: "available", createdAt: "", updatedAt: "", ...overrides });

describe("authorization policy", () => {
  const policy = new OwnerAuthorizationPolicy();
  it("rejects an actor reading another actor's job", () => expect(policy.canReadJob("user-b", job("user-a"))).toBe(false));
  it("allows owner to read and modify an active job", () => { expect(policy.canReadJob("user-a", job("user-a", "planning"))).toBe(true); expect(policy.canModifyJob("user-a", job("user-a", "planning"))).toBe(true); });
  it("allows download only for ready available matching artifacts", () => { expect(policy.canDownloadArtifact("user-a", job("user-a"), artifact())).toBe(true); expect(policy.canDownloadArtifact("user-a", job("user-a", "rendering"), artifact())).toBe(false); expect(policy.canDownloadArtifact("user-a", job("user-a"), artifact({ jobId: "job-2" }))).toBe(false); });
});
