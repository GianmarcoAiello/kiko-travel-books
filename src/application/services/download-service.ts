import type { GuideJob } from "@/domain/guide-job";
import { AuthorizationError, NotReadyError } from "@/domain/errors";
import type { AuthorizationPolicy } from "@/application/policies/authorization-policy";
import type { ArtifactCatalog, DownloadBlobStore, ProtectedReference } from "@/ports/storage";

export interface JobReader { findById(id: string): Promise<GuideJob | null>; }
export class DownloadService {
  constructor(private readonly jobs: JobReader, private readonly artifacts: ArtifactCatalog, private readonly blobs: DownloadBlobStore, private readonly authorization: AuthorizationPolicy, private readonly lifetimeSeconds = 300) {}
  async issueReference(actorId: string, jobId: string, artifactId: string): Promise<ProtectedReference> {
    const job = await this.jobs.findById(jobId); const artifact = await this.artifacts.findById(artifactId);
    if (!job || !artifact || !this.authorization.canDownloadArtifact(actorId, job, artifact)) throw new AuthorizationError();
    if (artifact.status !== "available" || job.status !== "ready" || artifact.kind !== "pdf") throw new NotReadyError();
    return this.blobs.createProtectedReference(artifact.storageKey, this.lifetimeSeconds);
  }
}
