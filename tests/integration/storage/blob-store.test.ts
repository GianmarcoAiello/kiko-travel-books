import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { namespaceFor } from "@/ports/storage";
import { VercelBlobStore } from "@/adapters/storage/blob-blob-store";
import { verifyDownloadReference } from "@/adapters/storage/protected-download";

describe.skipIf(!process.env.BLOB_READ_WRITE_TOKEN)("vercel blob store", () => {
  const secret = process.env.KIKO_DOWNLOAD_SECRET ?? "integration-test-download-secret";
  // Built lazily per test: vitest evaluates suite bodies even when skipped.
  let store: VercelBlobStore;
  const buildStore = () => { store ??= new VercelBlobStore({ token: process.env.BLOB_READ_WRITE_TOKEN, downloadSecret: secret }); return store; };
  const ownerId = `it-${randomUUID()}`;
  const jobId = `job-${randomUUID()}`;
  const artifactId = `pdf-${randomUUID()}`;
  const key = namespaceFor("test", ownerId, jobId, artifactId);
  const written: string[] = [];

  afterAll(async () => {
    for (const writtenKey of written) await buildStore().delete(writtenKey).catch(() => undefined);
  });

  it("roundtrips bytes and content type", async () => {
    const content = new TextEncoder().encode(`%PDF-${randomUUID()}\n`);
    written.push(key);
    const reference = await buildStore().put(key, content, "application/pdf");
    expect(reference).toEqual({ key, contentType: "application/pdf", size: content.byteLength });
    const fetched = await buildStore().get(key);
    expect(Buffer.from(fetched).equals(Buffer.from(content))).toBe(true);
  });

  it("issues a protected reference that expires and verifies with the same secret", async () => {
    const before = Date.now();
    const reference = await buildStore().createProtectedReference(key, 120);
    const url = new URL(reference.url);
    expect(url.pathname).toBe(`/api/guides/${jobId}/download`);
    const exp = Number(url.searchParams.get("exp"));
    expect(Number.isInteger(exp)).toBe(true);
    expect(exp * 1000).toBeGreaterThanOrEqual(before + 120_000 - 1_000);
    expect(exp * 1000).toBeLessThanOrEqual(Date.now() + 120_000 + 1_000);
    expect(new Date(reference.expiresAt).getTime()).toBe(exp * 1000);
    expect(verifyDownloadReference({ jobId, artifactId, storageKey: key, exp }, url.searchParams.get("sig") ?? "", secret)).toBe(true);
  });

  it("rejects tampered protected-reference parameters", async () => {
    const reference = await buildStore().createProtectedReference(key, 120);
    const url = new URL(reference.url);
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig") ?? "";
    expect(verifyDownloadReference({ jobId: `other-${jobId}`, artifactId, storageKey: key, exp }, sig, secret)).toBe(false);
    expect(verifyDownloadReference({ jobId, artifactId: `other-${artifactId}`, storageKey: key, exp }, sig, secret)).toBe(false);
    expect(verifyDownloadReference({ jobId, artifactId, storageKey: `${key}/../secret`, exp }, sig, secret)).toBe(false);
    expect(verifyDownloadReference({ jobId, artifactId, storageKey: key, exp: exp + 3_600 }, sig, secret)).toBe(false);
    expect(verifyDownloadReference({ jobId, artifactId, storageKey: key, exp }, `${sig.slice(0, -2)}00`, secret)).toBe(false);
  });

  it("fails get after delete", async () => {
    const deleteKey = namespaceFor("test", ownerId, jobId, `gone-${randomUUID()}`);
    const content = new TextEncoder().encode("%PDF-transient\n");
    written.push(deleteKey);
    await buildStore().put(deleteKey, content, "application/pdf");
    await buildStore().delete(deleteKey);
    await expect(buildStore().get(deleteKey)).rejects.toThrow(/not found|notFound/i);
  });
});
