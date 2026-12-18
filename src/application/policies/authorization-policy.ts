import type { ArtifactManifest } from "@/domain/artifacts";
import type { GuideJob } from "@/domain/guide-job";

export interface AuthorizationPolicy {
  canReadJob(actorId: string, job: GuideJob): boolean;
  canModifyJob(actorId: string, job: GuideJob): boolean;
  canDownloadArtifact(actorId: string, job: GuideJob, artifact: ArtifactManifest): boolean;
}

export class OwnerAuthorizationPolicy implements AuthorizationPolicy {
  canReadJob(actorId: string, job: GuideJob): boolean { return actorId.length > 0 && actorId === job.ownerId; }
  canModifyJob(actorId: string, job: GuideJob): boolean { return this.canReadJob(actorId, job) && !["ready", "cancelled"].includes(job.status); }
  canDownloadArtifact(actorId: string, job: GuideJob, artifact: ArtifactManifest): boolean {
    return this.canReadJob(actorId, job) && artifact.ownerId === actorId && artifact.jobId === job.id && artifact.status === "available" && job.status === "ready";
  }
}
