import type { JobEventService } from "@/application/services/job-event-service";

export function getGuideEvents(service: JobEventService, jobId: string, afterSequence = 0) {
  return service.replay(jobId, afterSequence);
}
