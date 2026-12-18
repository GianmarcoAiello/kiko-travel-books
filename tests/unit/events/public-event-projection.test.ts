import { describe, expect, it } from "vitest";
import { MemoryEventPublisher } from "@/adapters/memory/memory-event-publisher";
import { toPublicGuideEvent } from "@/application/services/job-event-service";

describe("public guide events", () => {
  it("removes provider-private payload fields", () => {
    const event = toPublicGuideEvent({ jobId: "job-a", type: "step.done", job: { status: "planning", phase: "planning" }, payload: { prompt: "secret", rawProviderResponse: "secret", title: "ok", nested: { providerResponse: "secret", safe: true } } });
    expect(event.payload).toEqual({ title: "ok", nested: { safe: true } });
  });
  it("sequences events per job and supports replay", async () => {
    const publisher = new MemoryEventPublisher();
    const first = await publisher.publish({ jobId: "job-a", type: "one", job: { status: "draft", phase: "draft" } });
    const second = await publisher.publish({ jobId: "job-a", type: "two", job: { status: "draft", phase: "draft" } });
    expect(second.sequence).toBe(first.sequence + 1);
    expect((await publisher.list("job-a", first.sequence))).toEqual([second]);
  });
});
