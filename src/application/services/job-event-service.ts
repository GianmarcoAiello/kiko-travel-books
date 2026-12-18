import type { GuideJob } from "@/domain/guide-job";
import type { GuidePhase, GuideStatus } from "@/domain/states";

export type GuideEvent = {
  eventId: string;
  jobId: string;
  sequence: number;
  type: string;
  publicStatus: GuideStatus;
  phase: GuidePhase;
  progress?: number;
  requiresAction?: boolean;
  payload?: Record<string, unknown>;
};

export type InternalGuideEvent = {
  eventId?: string;
  jobId: string;
  type: string;
  job: Pick<GuideJob, "status" | "phase">;
  progress?: number;
  requiresAction?: boolean;
  payload?: Record<string, unknown>;
};

const PRIVATE_KEYS = new Set(["prompt", "rawProviderResponse", "providerPayload", "providerResponse", "trace", "credentials"]);
function redactForPublicEvent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactForPublicEvent);
  if (!value || typeof value !== "object") return value;
  const clean: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (!PRIVATE_KEYS.has(key)) clean[key] = redactForPublicEvent(nested);
  }
  return clean;
}
function publicPayload(payload: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!payload) return undefined;
  return redactForPublicEvent(payload) as Record<string, unknown>;
}
export { redactForPublicEvent };

export function toPublicGuideEvent(input: InternalGuideEvent, sequence = 1): GuideEvent {
  const event: GuideEvent = {
    eventId: input.eventId ?? `${input.jobId}-${sequence}`,
    jobId: input.jobId,
    sequence,
    type: input.type,
    publicStatus: input.job.status,
    phase: input.job.phase,
  };
  if (input.progress !== undefined) event.progress = input.progress;
  if (input.requiresAction !== undefined) event.requiresAction = input.requiresAction;
  const payload = publicPayload(input.payload);
  if (payload && Object.keys(payload).length > 0) event.payload = payload;
  return event;
}

export interface GuideJobEventPublisher {
  publish(event: InternalGuideEvent): Promise<GuideEvent>;
  list(jobId: string, afterSequence?: number): Promise<GuideEvent[]>;
}

export class JobEventService {
  constructor(private readonly publisher: GuideJobEventPublisher) {}

  publish(event: InternalGuideEvent): Promise<GuideEvent> { return this.publisher.publish(event); }
  replay(jobId: string, afterSequence = 0): Promise<GuideEvent[]> { return this.publisher.list(jobId, afterSequence); }
}
