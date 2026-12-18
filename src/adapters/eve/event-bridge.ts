import type { GuidePhase, GuideStatus } from "@/domain/states";

export type RuntimeEvent = { jobId: string; type: "step.started" | "step.completed" | "waiting" | "workflow.completed" | "workflow.failed"; stepKey?: string; errorCode?: string };
export type PublicGuideEvent = { eventId: string; jobId: string; sequence: number; type: string; publicStatus: GuideStatus; phase: GuidePhase; progress?: number; requiresAction?: boolean; payload?: Record<string, unknown> };
export interface PublicEventSink { publish(event: PublicGuideEvent): Promise<PublicGuideEvent> }

/** Converts eve/runtime events into compact, sequenced application events. */
export class EventBridge {
  private readonly sequences = new Map<string, number>();
  constructor(private readonly sink?: PublicEventSink) {}
  async emit(runtime: RuntimeEvent, state: { status: GuideStatus; phase: GuidePhase }): Promise<PublicGuideEvent> {
    const sequence = (this.sequences.get(runtime.jobId) ?? 0) + 1;
    this.sequences.set(runtime.jobId, sequence);
    const event: PublicGuideEvent = {
      eventId: `${runtime.jobId}:${sequence}`, jobId: runtime.jobId, sequence, type: runtime.type,
      publicStatus: state.status, phase: state.phase,
      ...(runtime.type === "workflow.completed" ? { progress: 1 } : {}),
      ...(runtime.type === "waiting" ? { requiresAction: true } : {}),
      ...(runtime.stepKey ? { payload: { stepKey: runtime.stepKey } } : runtime.errorCode ? { payload: { errorCode: runtime.errorCode } } : {}),
    };
    return this.sink ? this.sink.publish(event) : event;
  }
}
