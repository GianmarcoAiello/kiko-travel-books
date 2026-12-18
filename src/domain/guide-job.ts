import type { GuideRequest } from "@/domain/contracts";
import { DomainTransitionError } from "@/domain/errors";
import type { GuidePhase, GuideStatus } from "@/domain/states";

export type GuideJob = {
  id: string;
  ownerId: string;
  request: GuideRequest;
  status: GuideStatus;
  phase: GuidePhase;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** eve runtime session bound to this job, when generation runs durably. */
  eveSessionId?: string;
  eveRunId?: string;
  /** Open user-input request blocking this job, when status is needs-user-input. */
  pendingInputRequestId?: string;
};

export type JobEvent =
  | { type: "normalization.started" }
  | { type: "itinerary.ambiguous" }
  | { type: "itinerary.confirmed" }
  | { type: "planning.started" }
  | { type: "researching.started" }
  | { type: "composition.started" }
  | { type: "assets.started" }
  | { type: "map.started" }
  | { type: "rendering.started" }
  | { type: "validation.started" }
  | { type: "revision.required" }
  | { type: "job.ready" }
  | { type: "user-input.required" }
  | { type: "retry.started" }
  | { type: "job.failed" }
  | { type: "job.cancelled" };

const transitions: Record<GuideStatus, Partial<Record<JobEvent["type"], GuideStatus>>> = {
  draft: { "normalization.started": "normalizing", "job.cancelled": "cancelled" },
  normalizing: { "itinerary.ambiguous": "needs-itinerary-confirmation", "itinerary.confirmed": "queued", "user-input.required": "needs-user-input", "job.failed": "failed", "job.cancelled": "cancelled" },
  "needs-itinerary-confirmation": { "itinerary.confirmed": "queued", "job.failed": "failed", "job.cancelled": "cancelled" },
  queued: { "planning.started": "planning", "job.failed": "failed", "job.cancelled": "cancelled" },
  planning: { "researching.started": "researching", "user-input.required": "needs-user-input", "job.failed": "failed", "job.cancelled": "cancelled" },
  researching: { "composition.started": "composing", "job.failed": "failed", "job.cancelled": "cancelled" },
  composing: { "assets.started": "generating-assets", "job.failed": "failed", "job.cancelled": "cancelled" },
  "generating-assets": { "map.started": "composing-map", "job.failed": "failed", "job.cancelled": "cancelled" },
  "composing-map": { "rendering.started": "rendering", "job.failed": "failed", "job.cancelled": "cancelled" },
  rendering: { "validation.started": "validating", "job.failed": "failed", "job.cancelled": "cancelled" },
  validating: { "revision.required": "needs-revision", "job.ready": "ready", "job.failed": "failed", "job.cancelled": "cancelled" },
  "needs-revision": { "retry.started": "retrying", "job.cancelled": "cancelled" },
  ready: {},
  "needs-user-input": { "itinerary.confirmed": "queued", "retry.started": "retrying", "job.cancelled": "cancelled" },
  retrying: { "planning.started": "planning", "researching.started": "researching", "composition.started": "composing", "assets.started": "generating-assets", "map.started": "composing-map", "rendering.started": "rendering", "validation.started": "validating", "job.failed": "failed", "job.cancelled": "cancelled" },
  failed: { "retry.started": "retrying", "job.cancelled": "cancelled" },
  cancelled: {},
};

export function transitionJob(job: GuideJob, event: JobEvent): GuideJob {
  const status = transitions[job.status][event.type];
  if (!status) throw new DomainTransitionError(job.status, event.type);
  const now = new Date().toISOString();
  return { ...job, status, phase: isPhase(status) ? status : job.phase, version: job.version + 1, updatedAt: now };
}

function isPhase(status: GuideStatus): status is GuidePhase {
  return !["failed", "cancelled", "needs-user-input", "retrying"].includes(status);
}
