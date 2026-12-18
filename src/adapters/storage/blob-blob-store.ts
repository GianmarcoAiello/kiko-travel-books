import { del, get, put } from "@vercel/blob";
import type { BlobReference } from "@/domain/artifacts";
import type { BlobStore, DownloadBlobStore, ProtectedReference } from "@/ports/storage";
import { signDownloadReference } from "./protected-download";

export type VercelBlobStoreConfig = { token: string; downloadSecret: string; baseUrl: string };
/** Constructor overrides; explicit `undefined` members satisfy exactOptionalPropertyTypes. */
export type VercelBlobStoreOverrides = { token?: string | undefined; downloadSecret?: string | undefined; baseUrl?: string | undefined };

export const DEFAULT_APP_BASE_URL = "http://127.0.0.1:3000";

export class VercelBlobStore implements BlobStore, DownloadBlobStore {
  private readonly config: VercelBlobStoreConfig;

  constructor(overrides?: VercelBlobStoreOverrides) {
    this.config = {
      token: overrides?.token ?? process.env.BLOB_READ_WRITE_TOKEN ?? "",
      downloadSecret: overrides?.downloadSecret ?? process.env.KIKO_DOWNLOAD_SECRET ?? "",
      baseUrl: overrides?.baseUrl ?? process.env.KIKO_APP_BASE_URL ?? DEFAULT_APP_BASE_URL,
    };
    if (!this.config.token) throw new Error("BLOB_READ_WRITE_TOKEN is required for VercelBlobStore");
  }

  /**
   * The download secret is enforced at first use, not construction: the
   * composition root is evaluated during `next build` page-data collection,
   * where the secret is legitimately absent (CI, preview builds). Failing at
   * first write/sign keeps the invariant — no artifact is stored that the
   * deployment could not later distribute — without making the app unbuildable.
   */
  private requireDownloadSecret(): string {
    if (!this.config.downloadSecret) throw new Error("KIKO_DOWNLOAD_SECRET is required for VercelBlobStore");
    return this.config.downloadSecret;
  }

  async put(key: string, content: Uint8Array, contentType: string): Promise<BlobReference> {
    this.requireDownloadSecret();
    // allowOverwrite keeps repeated puts with the same key idempotent.
    const result = await put(key, toBuffer(content), { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
    return { key: result.pathname, contentType: result.contentType, size: content.byteLength };
  }

  async get(key: string): Promise<Uint8Array> {
    const result = await get(key, { access: "private" });
    if (!result || !result.stream) throw new Error(`blob not found: ${key}`);
    return new Uint8Array(await new Response(result.stream).arrayBuffer());
  }

  async delete(key: string): Promise<void> { await del(key); }

  async createProtectedReference(storageKey: string, expiresInSeconds: number): Promise<ProtectedReference> {
    const downloadSecret = this.requireDownloadSecret();
    const { jobId, artifactId } = splitStorageKey(storageKey);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const signature = signDownloadReference({ jobId, artifactId, storageKey, exp }, downloadSecret);
    const url = new URL(`/api/guides/${jobId}/download`, this.config.baseUrl);
    url.searchParams.set("artifact", artifactId);
    url.searchParams.set("exp", String(exp));
    url.searchParams.set("sig", signature);
    return { url: url.toString(), expiresAt: new Date(exp * 1000).toISOString() };
  }
}

function toBuffer(content: Uint8Array): Buffer {
  return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
}

/** Storage keys are namespaceFor(environment, ownerId, jobId, artifactId). */
function splitStorageKey(storageKey: string): { jobId: string; artifactId: string } {
  const parts = storageKey.split("/");
  if (parts.length !== 4 || !parts[2] || !parts[3]) {
    throw new Error(`storage key must be environment/owner/job/artifact: ${storageKey}`);
  }
  return { jobId: parts[2], artifactId: parts[3] };
}
