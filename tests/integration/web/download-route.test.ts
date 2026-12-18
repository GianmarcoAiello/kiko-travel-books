import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactManifest } from "@/domain/artifacts";
import { signDownloadReference } from "@/adapters/storage/protected-download";

// Must run before the runtime module is evaluated: the composition root sources
// KIKO_DOWNLOAD_SECRET once at import time.
vi.hoisted(() => {
  process.env.KIKO_DOWNLOAD_SECRET = "route-test-download-secret";
});

// Placeholder-auth posture for this suite (no Clerk keys): the x-actor-id header
// is the credential, so ownership cases can be exercised without Clerk.
beforeEach(() => { vi.stubEnv("CLERK_SECRET_KEY", ""); });
afterEach(() => { vi.unstubAllEnvs(); });

// The route reads bytes through the composed blob store, which is the memory
// fallback here (no BLOB_READ_WRITE_TOKEN); artifacts are seeded directly into it.
import { GET } from "../../../app/api/guides/[jobId]/download/route";
import { artifactCatalog, blobStore, downloadSecret } from "../../../app/api/guides/runtime";

const secret = downloadSecret;
const jobId = `job-${randomUUID()}`;
const owner = `owner-${randomUUID()}`;
let seq = 0;

async function seedArtifact(statuses: Array<"available" | "failed" | "quarantined" | "superseded" | "deleted">): Promise<ArtifactManifest> {
  const id = `art-${++seq}-${randomUUID()}`;
  let manifest = await artifactCatalog.createManifest({
    id, ownerId: owner, jobId, kind: "pdf", storageKey: `test/${owner}/${jobId}/${id}`,
    contentType: "application/pdf", size: 16, idempotencyKey: `key-${id}`,
  });
  await blobStore.put(manifest.storageKey, new TextEncoder().encode(`pdf-bytes:${manifest.storageKey}`), "application/pdf");
  for (const status of statuses) {
    manifest = status === "available" ? await artifactCatalog.markAvailable(id)
      : status === "failed" ? await artifactCatalog.markFailed(id)
      : status === "quarantined" ? await artifactCatalog.markQuarantined(id)
      : status === "superseded" ? await seedSupersede(manifest)
      : await artifactCatalog.markDeleted(id);
  }
  return manifest;
}

async function seedSupersede(manifest: ArtifactManifest): Promise<ArtifactManifest> {
  const replacement = await artifactCatalog.createManifest({
    ownerId: owner, jobId, kind: "pdf", storageKey: `test/${owner}/${jobId}/repl-${randomUUID()}`,
    contentType: "application/pdf", size: 16, idempotencyKey: `repl-${manifest.id}`,
  });
  await artifactCatalog.markAvailable(replacement.id);
  await artifactCatalog.supersede(manifest.id, replacement.id);
  return (await artifactCatalog.getManifest(manifest.id))!;
}

function downloadRequest(manifest: ArtifactManifest, overrides: { exp?: number; sig?: string; actor?: string } = {}): Request {
  const exp = overrides.exp ?? Math.floor(Date.now() / 1000) + 120;
  const sig = overrides.sig ?? signDownloadReference({ jobId, artifactId: manifest.id, storageKey: manifest.storageKey, exp }, secret);
  return new Request(`http://localhost/api/guides/${jobId}/download?artifact=${encodeURIComponent(manifest.id)}&exp=${exp}&sig=${sig}`, { headers: { "x-actor-id": overrides.actor ?? owner } });
}

describe("download route lifecycle gating", () => {
  it("serves an available artifact", async () => {
    const manifest = await seedArtifact(["available"]);
    const response = await GET(downloadRequest(manifest), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(await response.text()).toBe(`pdf-bytes:${manifest.storageKey}`);
  });

  it("stops serving quarantined artifacts", async () => {
    const manifest = await seedArtifact(["failed", "quarantined"]);
    expect((await GET(downloadRequest(manifest), { params: Promise.resolve({ jobId }) })).status).toBe(404);
  });

  it("stops serving superseded artifacts", async () => {
    const manifest = await seedArtifact(["available", "superseded"]);
    expect((await GET(downloadRequest(manifest), { params: Promise.resolve({ jobId }) })).status).toBe(404);
  });

  it("stops serving deleted artifacts", async () => {
    const manifest = await seedArtifact(["deleted"]);
    expect((await GET(downloadRequest(manifest), { params: Promise.resolve({ jobId }) })).status).toBe(404);
  });

  it("returns 404 for unknown artifacts", async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const response = await GET(new Request(`http://localhost/api/guides/${jobId}/download?artifact=missing&exp=${exp}&sig=${"a".repeat(64)}`, { headers: { "x-actor-id": owner } }), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(404);
  });

  it("rejects expired references", async () => {
    const manifest = await seedArtifact(["available"]);
    const response = await GET(downloadRequest(manifest, { exp: Math.floor(Date.now() / 1000) - 10 }), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(403);
  });

  it("rejects tampered signatures", async () => {
    const manifest = await seedArtifact(["available"]);
    const response = await GET(downloadRequest(manifest, { sig: "0".repeat(64) }), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(403);
  });

  it("rejects malformed references", async () => {
    const response = await GET(new Request(`http://localhost/api/guides/${jobId}/download`, { headers: { "x-actor-id": owner } }), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(400);
  });

  it("rejects unauthenticated requests before evaluating the reference", async () => {
    const manifest = await seedArtifact(["available"]);
    const exp = Math.floor(Date.now() / 1000) + 120;
    const sig = signDownloadReference({ jobId, artifactId: manifest.id, storageKey: manifest.storageKey, exp }, secret);
    const response = await GET(new Request(`http://localhost/api/guides/${jobId}/download?artifact=${encodeURIComponent(manifest.id)}&exp=${exp}&sig=${sig}`), { params: Promise.resolve({ jobId }) });
    expect(response.status).toBe(401);
  });

  it("returns 404 when a non-owner presents a valid signed reference", async () => {
    const manifest = await seedArtifact(["available"]);
    expect((await GET(downloadRequest(manifest, { actor: `intruder-${randomUUID()}` }), { params: Promise.resolve({ jobId }) })).status).toBe(404);
  });

  it("gives non-owners the same 404 for available and quarantined artifacts", async () => {
    const intruder = `intruder-${randomUUID()}`;
    const available = await seedArtifact(["available"]);
    const quarantined = await seedArtifact(["failed", "quarantined"]);
    expect((await GET(downloadRequest(available, { actor: intruder }), { params: Promise.resolve({ jobId }) })).status).toBe(404);
    expect((await GET(downloadRequest(quarantined, { actor: intruder }), { params: Promise.resolve({ jobId }) })).status).toBe(404);
  });
});
