import { describe, expect, it } from "vitest";
import { ArtifactService } from "@/application/services/artifact-service";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { MemoryJobRepository, ConcurrentTransitionError } from "@/adapters/memory/memory-job-repository";
import type { GuideJob } from "@/domain/guide-job";
import type { GuideRequest } from "@/domain/contracts";

describe("artifact lifecycle", () => {
  it("publishes an owner-scoped artifact only after storage and manifest completion", async () => {
    const blobStore = new MemoryBlobStore();
    const service = new ArtifactService(new MemoryArtifactCatalog(), blobStore, { environment: "production" });
    const jsonBytes = new TextEncoder().encode('{"ok":true}');
    const artifact = await service.writeArtifact({ ownerId: "owner-1", jobId: "job-a", kind: "guide-plan", idempotencyKey: "step-1" }, jsonBytes);
    expect(artifact.status).toBe("available");
    expect(artifact.ownerId).toBe("owner-1");
    expect(await blobStore.get(artifact.storageKey)).toEqual(jsonBytes);
  });

  it("replays an idempotent write without creating another artifact", async () => {
    const catalog = new MemoryArtifactCatalog();
    const service = new ArtifactService(catalog, new MemoryBlobStore(), { environment: "production" });
    const input = { ownerId: "owner-1", jobId: "job-a", kind: "guide-plan", idempotencyKey: "step-1" };
    const bytes = new TextEncoder().encode("same");
    const first = await service.writeArtifact(input, bytes);
    const second = await service.writeArtifact(input, bytes);
    expect(second).toEqual(first);
  });

  it("compensates storage when manifest creation fails", async () => {
    const blobStore = new MemoryBlobStore();
    const catalog = new MemoryArtifactCatalog();
    catalog.createManifest = async () => { throw new Error("database unavailable"); };
    const service = new ArtifactService(catalog, blobStore, { environment: "production" });
    await expect(service.writeArtifact({ ownerId: "owner-1", jobId: "job-a", kind: "guide-plan", idempotencyKey: "step-1" }, new Uint8Array([1]))).rejects.toThrow("database unavailable");
    await expect(blobStore.get("production/owner-1/job-a/unknown")).rejects.toThrow();
  });

  it("supports terminal lifecycle operations", async () => {
    const catalog = new MemoryArtifactCatalog();
    const input = { ownerId: "owner-1", jobId: "job-a", kind: "plan", storageKey: "k", contentType: "application/json", size: 1, idempotencyKey: "x" };
    const artifact = await catalog.createManifest(input);
    expect((await catalog.markFailed(artifact.id)).status).toBe("failed");
    const quarantined = await catalog.markQuarantined(artifact.id);
    expect(quarantined.status).toBe("quarantined");
    expect((await catalog.markDeleted(artifact.id)).status).toBe("deleted");
  });

  it("rejects a job transition when its version is stale", async () => {
    const request = { schemaVersion: "v1", id: "request-1", collection: "kiko-travel-books", destination: "Japan", language: "it", ageBand: "6-8", format: "A4", activityProfile: "standard", tripDuration: 1, trip: { days: 1, stops: [], relationships: [] }, editorialFocus: [] } as GuideRequest;
    const job = { id: "job-1", ownerId: "owner-1", request, status: "draft", phase: "draft", version: 0, createdAt: "now", updatedAt: "now" } as GuideJob;
    const repository = new MemoryJobRepository(); await repository.create(job);
    await repository.transition(job.id, { type: "normalization.started" }, 0);
    await expect(repository.transition(job.id, { type: "job.cancelled" }, 0)).rejects.toBeInstanceOf(ConcurrentTransitionError);
  });

  it("does not replace bytes when an available artifact is marked available again", async () => {
    const catalog = new MemoryArtifactCatalog();
    const first = await catalog.createManifest({ ownerId: "owner-1", jobId: "job-a", kind: "guide-plan", storageKey: "k", contentType: "application/json", size: 1, idempotencyKey: "x" });
    const available = await catalog.markAvailable(first.id);
    await expect(catalog.markAvailable(first.id)).resolves.toEqual(available);
  });
});
