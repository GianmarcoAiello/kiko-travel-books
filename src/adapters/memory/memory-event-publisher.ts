import type { GuideEvent, GuideJobEventPublisher, InternalGuideEvent } from "@/application/services/job-event-service";
import { toPublicGuideEvent } from "@/application/services/job-event-service";

export class MemoryEventPublisher implements GuideJobEventPublisher {
  private readonly events = new Map<string, GuideEvent[]>();

  async publish(input: InternalGuideEvent): Promise<GuideEvent> {
    const events = this.events.get(input.jobId) ?? [];
    const event = toPublicGuideEvent(input, events.length + 1);
    events.push(event);
    this.events.set(input.jobId, events);
    return event;
  }

  async list(jobId: string, afterSequence = 0): Promise<GuideEvent[]> {
    return (this.events.get(jobId) ?? []).filter((event) => event.sequence > afterSequence);
  }
}
