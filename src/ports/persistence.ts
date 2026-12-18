import type { GuideJob, JobEvent } from "@/domain/guide-job";
import type { ArtifactManifest, ArtifactManifestInput } from "@/domain/artifacts";
export interface GuideJobRepository {
  create(job: GuideJob): Promise<GuideJob>;
  getById(jobId: string): Promise<GuideJob | null>;
  transition(jobId: string, event: JobEvent, expectedVersion: number): Promise<GuideJob>;
  /** Persists job metadata changes (eve session binding, pending input request) with an optimistic version guard; rejects on version conflict. */
  update(job: GuideJob): Promise<GuideJob>;
}
export interface ArtifactCatalog { listForJob(jobId: string): Promise<ArtifactManifest[]>; findByIdempotency?(ownerId: string, jobId: string, idempotencyKey: string): Promise<ArtifactManifest | null>; createManifest(input: ArtifactManifestInput): Promise<ArtifactManifest>; getManifest(artifactId: string): Promise<ArtifactManifest | null>; markAvailable(artifactId: string): Promise<ArtifactManifest>; markFailed(artifactId: string): Promise<ArtifactManifest>; markQuarantined(artifactId: string): Promise<ArtifactManifest>; markDeleted(artifactId: string): Promise<ArtifactManifest>; supersede(oldId: string, replacementId: string): Promise<void>; }
