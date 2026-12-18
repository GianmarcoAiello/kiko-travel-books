export const ARTIFACT_STATUSES = ["created", "validating", "available", "superseded", "failed", "quarantined", "deleted"] as const;
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number];
export type ArtifactManifest = {
  id: string;
  ownerId: string;
  jobId: string;
  kind: string;
  storageKey: string;
  contentType: string;
  size: number;
  status: ArtifactStatus;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  replacementId?: string;
  /** Immutable artifact IDs consumed to produce this artifact. */
  dependencyIds?: string[];
  /** Workflow step that produced the artifact, when applicable. */
  stepKey?: string;
  expiresAt?: string;
};
export type ArtifactManifestInput = Omit<ArtifactManifest, "id" | "status" | "createdAt" | "updatedAt"> & { id?: string };
export type BlobReference = { key: string; contentType: string; size: number };
export type ProtectedReference = { url: string; expiresAt: string };
