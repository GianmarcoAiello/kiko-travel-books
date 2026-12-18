import { describe, expect, it } from "vitest";
import { commandContext, handleCreateGuideJob } from "@/application/commands/create-guide-job";
import { handleConfirmItinerary } from "@/application/commands/confirm-itinerary";
import type { CommandStore } from "@/ports/commands";
import type { GuideRequest } from "@/domain/contracts";

const payload = { schemaVersion: "v1", id: "request-1", collection: "kiko-travel-books", destination: "Japan", language: "it", ageBand: "6-8", format: "A4", activityProfile: "standard", tripDuration: 3, trip: { days: 3, stops: [{ id: "tokyo", label: "Tokyo", kind: "city", day: 1 }], relationships: [] }, editorialFocus: ["cities"] } as GuideRequest;
const envelope = { commandId: "command-1", actorId: "owner-1", idempotencyKey: "idem-1", payload };

describe("command idempotency", () => {
  it("returns the original job for repeated create command", () => { const context = commandContext(); const first = handleCreateGuideJob(envelope, context); const second = handleCreateGuideJob({ ...envelope, commandId: "command-2" }, context); expect(second.replayed).toBe(true); expect(second.job).toBe(first.job); expect(context.jobs.size).toBe(1); });
  it("does not apply confirmation twice", async () => { const context = commandContext(); const created = handleCreateGuideJob(envelope, context); context.jobs.set(created.job.id, { ...created.job, status: "needs-itinerary-confirmation", phase: "needs-itinerary-confirmation" }); const command = { commandId: "confirm-1", actorId: "owner-1", jobId: created.job.id, idempotencyKey: "confirm-idem", payload: {} }; const first = await handleConfirmItinerary(command, context); const second = await handleConfirmItinerary({ ...command, commandId: "confirm-2" }, context); expect(first.replayed).toBe(false); expect(second.replayed).toBe(true); expect(second.job.version).toBe(1); });
  it("replays an explicit job only for the same full request", () => { const context = commandContext(); const first = handleCreateGuideJob({ ...envelope, jobId: "shared-job" }, context); const replay = handleCreateGuideJob({ ...envelope, commandId: "other", jobId: first.job.id }, context); expect(replay.replayed).toBe(true); expect(replay.job).toBe(first.job); expect(() => handleCreateGuideJob({ ...envelope, commandId: "different", jobId: first.job.id, payload: { ...payload, destination: "Rome" } }, context)).toThrow("job already exists"); });
  it("does not disclose an explicit job collision to another actor", () => { const context = commandContext(); const first = handleCreateGuideJob({ ...envelope, jobId: "shared-job" }, context); expect(() => handleCreateGuideJob({ ...envelope, actorId: "owner-2", commandId: "other", jobId: first.job.id, idempotencyKey: "other-idem" }, context)).toThrow("job already exists"); });
  it("rejects reuse of an idempotency key for a different request", () => { const context = commandContext(); handleCreateGuideJob(envelope, context); expect(() => handleCreateGuideJob({ ...envelope, commandId: "other", payload: { ...payload, destination: "Rome" } }, context)).toThrow("idempotency key reused"); });
  it("rejects confirmation unless the job is awaiting itinerary confirmation", async () => { const context = commandContext(); const created = handleCreateGuideJob(envelope, context); await expect(handleConfirmItinerary({ ...envelope, jobId: created.job.id, idempotencyKey: "confirm", commandId: "confirm", payload: {} }, context)).rejects.toThrow("invalid transition"); });
  it("rejects stale confirmation versions", async () => { const context = commandContext(); const created = handleCreateGuideJob(envelope, context); context.jobs.set(created.job.id, { ...created.job, status: "needs-itinerary-confirmation", phase: "needs-itinerary-confirmation", version: 3 }); await expect(handleConfirmItinerary({ ...envelope, jobId: created.job.id, expectedVersion: 2, idempotencyKey: "confirm", commandId: "confirm", payload: {} }, context)).rejects.toThrow("version conflict"); });
  it("rejects retry and cancellation when transition or version is invalid", async () => { const context = commandContext(); const created = handleCreateGuideJob(envelope, context); const { handleRetryGuideJob } = await import("@/application/commands/retry-guide-job"); const { handleCancelGuideJob } = await import("@/application/commands/cancel-guide-job"); await expect(handleRetryGuideJob({ ...envelope, jobId: created.job.id, payload: {}, idempotencyKey: "retry" }, context)).rejects.toThrow("invalid transition"); await expect(handleCancelGuideJob({ ...envelope, jobId: created.job.id, payload: {}, expectedVersion: 7, idempotencyKey: "cancel" }, context)).rejects.toThrow("version conflict"); });
});

describe("command ownership and transitions", () => {
  it("cancels an owned draft through the transition policy", async () => { const context = commandContext(); const created = handleCreateGuideJob(envelope, context); const { handleCancelGuideJob } = await import("@/application/commands/cancel-guide-job"); expect((await handleCancelGuideJob({ ...envelope, jobId: created.job.id, payload: {}, idempotencyKey: "cancel" }, context)).job.status).toBe("cancelled"); });
});

describe("CommandStore-backed idempotency", () => {
  function fakeStore(): CommandStore & { saved: Array<{ ownerId: string; idempotencyKey: string }> } {
    const results = new Map<string, unknown>();
    const saved: Array<{ ownerId: string; idempotencyKey: string }> = [];
    return {
      saved,
      async find(ownerId: string, idempotencyKey: string) { return results.get(`${ownerId}:${idempotencyKey}`) ?? null; },
      async save(ownerId: string, idempotencyKey: string, result: unknown) { saved.push({ ownerId, idempotencyKey }); if (!results.has(`${ownerId}:${idempotencyKey}`)) results.set(`${ownerId}:${idempotencyKey}`, result); },
    };
  }

  function confirmedContext() {
    const context = commandContext();
    const created = handleCreateGuideJob(envelope, context);
    context.jobs.set(created.job.id, { ...created.job, status: "needs-itinerary-confirmation", phase: "needs-itinerary-confirmation" });
    return { context, job: created.job };
  }

  it("replays a confirmation from the store without re-applying the transition", async () => {
    const { context, job } = confirmedContext();
    const store = fakeStore();
    const command = { commandId: "confirm-1", actorId: "owner-1", jobId: job.id, idempotencyKey: "confirm-idem", payload: {} };
    const first = await handleConfirmItinerary(command, context, store);
    const second = await handleConfirmItinerary({ ...command, commandId: "confirm-2" }, context, store);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.job).toEqual(first.job);
    expect(second.job.version).toBe(first.job.version);
    expect(store.saved).toEqual([{ ownerId: "owner-1", idempotencyKey: "confirm-idem" }]);
  });

  it("replays cancellation and retry from the store across processes", async () => {
    const { context, job } = confirmedContext();
    const store = fakeStore();
    const { handleCancelGuideJob } = await import("@/application/commands/cancel-guide-job");
    const { handleRetryGuideJob } = await import("@/application/commands/retry-guide-job");
    const cancel = { commandId: "cancel-1", actorId: "owner-1", jobId: job.id, idempotencyKey: "cancel-idem", payload: {} };
    const firstCancel = await handleCancelGuideJob(cancel, context, store);
    expect(firstCancel.replayed).toBe(false);
    expect((await handleCancelGuideJob({ ...cancel, commandId: "cancel-2" }, context, store)).replayed).toBe(true);
    const retryContext = commandContext();
    const failedJob = handleCreateGuideJob(envelope, retryContext).job;
    // The domain keeps the last real phase on failure (transitionJob), so only status changes here.
    retryContext.jobs.set(failedJob.id, { ...failedJob, status: "failed" });
    const retry = { commandId: "retry-1", actorId: "owner-1", jobId: failedJob.id, idempotencyKey: "retry-idem", payload: {} };
    const firstRetry = await handleRetryGuideJob(retry, retryContext, store);
    expect(firstRetry.replayed).toBe(false);
    expect((await handleRetryGuideJob({ ...retry, commandId: "retry-2" }, retryContext, store)).replayed).toBe(true);
  });

  it("still stores nothing and replays from the context when no store is passed", async () => {
    const { context, job } = confirmedContext();
    const store = fakeStore();
    const command = { commandId: "confirm-1", actorId: "owner-1", jobId: job.id, idempotencyKey: "confirm-idem", payload: {} };
    const first = await handleConfirmItinerary(command, context);
    const second = await handleConfirmItinerary({ ...command, commandId: "confirm-2" }, context);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(store.saved).toEqual([]);
  });
});
