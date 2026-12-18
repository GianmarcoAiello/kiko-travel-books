import type { BlobReference, ProtectedReference } from "@/domain/artifacts";

export interface BlobStore {
  put(key: string, content: Uint8Array, contentType: string): Promise<BlobReference>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
  createProtectedReference?(storageKey: string, expiresInSeconds: number): Promise<ProtectedReference>;
}

export function namespaceFor(environment: string, ownerId: string, jobId: string, artifactId: string): string {
  return [environment, ownerId, jobId, artifactId].map(segment).join("/");
}

function segment(value: string): string {
  if (!value || value === "." || value === ".." || value.includes("/") || value.includes("\\")) {
    throw new Error("namespace segments must be non-empty path-safe values");
  }
  return value;
}

export interface ArtifactCatalog { findById(id: string): Promise<import("@/domain/artifacts").ArtifactManifest | null>; }
export type { ProtectedReference };
export interface DownloadBlobStore {
  createProtectedReference(storageKey: string, expiresInSeconds: number): Promise<ProtectedReference>;
}
