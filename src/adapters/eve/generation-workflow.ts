import type { GuideJob } from "@/domain/guide-job";
import type { ArtifactService } from "@/application/services/artifact-service";
import * as steps from "@/pipeline/workflow-steps";

/** Framework-neutral workflow plan. The eve adapter binds these checkpoints to its durable step API. */
export const GENERATION_STEPS = ["normalize", "plan", "research", "compose", "assets", "map", "render", "validate", "publish"] as const;
export type GenerationWorkflow = { jobId: string; artifactIds: string[]; waitingFor?: "itinerary-confirmation" };
export function createGenerationWorkflow(job: GuideJob, artifactService: ArtifactService): GenerationWorkflow {
  void artifactService;
  return { jobId: job.id, artifactIds: [], waitingFor: "itinerary-confirmation" };
}
export type WorkflowStepRegistry = typeof steps;
