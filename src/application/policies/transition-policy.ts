import type { GuideJob, JobEvent } from "@/domain/guide-job";
import { transitionJob } from "@/domain/guide-job";

export function applyTransition(job: GuideJob, event: JobEvent, expectedVersion?: number): GuideJob {
  if (expectedVersion !== undefined && expectedVersion !== job.version) throw new Error("version conflict");
  return transitionJob(job, event);
}
