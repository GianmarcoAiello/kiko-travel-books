import { createHmac, timingSafeEqual } from "node:crypto";
import type { DownloadBlobStore, ProtectedReference } from "@/ports/storage";

/** Adapter seam for signed URLs; production wiring supplies the storage SDK. */
export class InMemoryProtectedDownload implements DownloadBlobStore {
  readonly issued: Array<{ storageKey: string; expiresInSeconds: number }> = [];
  async createProtectedReference(storageKey: string, expiresInSeconds: number): Promise<ProtectedReference> {
    this.issued.push({ storageKey, expiresInSeconds });
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
    return { url: `protected://${encodeURIComponent(storageKey)}?expires=${encodeURIComponent(expiresAt)}`, expiresAt };
  }
}

/** Values bound into a download-route signature; exp is unix seconds. */
export type DownloadSignatureParams = { jobId: string; artifactId: string; storageKey: string; exp: number };

/** Canonical param string signed with HMAC-SHA256; field order is part of the contract. */
function canonicalDownloadParams(params: DownloadSignatureParams): string {
  return [params.jobId, params.artifactId, params.storageKey, String(params.exp)].join("\n");
}

export function signDownloadReference(params: DownloadSignatureParams, secret: string): string {
  return createHmac("sha256", secret).update(canonicalDownloadParams(params)).digest("hex");
}

export function verifyDownloadReference(params: DownloadSignatureParams, signature: string, secret: string): boolean {
  const expected = Buffer.from(signDownloadReference(params, secret), "hex");
  const provided = Buffer.from(signature, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
