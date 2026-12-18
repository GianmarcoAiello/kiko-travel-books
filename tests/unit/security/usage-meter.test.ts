import { describe, expect, it } from "vitest";
import { UsageMeter, exceedsCaps, usageBudgetCapsFromEnv, type UsageBudgetCaps } from "@/application/services/usage-meter";
import { MemoryUsageMeter } from "@/adapters/memory/memory-usage-meter";
import { InMemoryUsagePolicy } from "@/application/policies/usage-policy";
import type { MeteringService, UsageDelta, UsageMetrics } from "@/ports/metering";

const zero = (): UsageMetrics => ({ modelCalls: 0, modelTokensIn: 0, modelTokensOut: 0, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 });

/** Fake store: records deltas per job so tests can assert what the meter recorded. */
function fakeStore(initial: Record<string, UsageMetrics> = {}): MeteringService & { recorded: Array<{ ownerId: string; jobId: string; delta: UsageDelta }> } {
  const jobs = new Map(Object.entries(initial));
  const owners = new Map<string, Set<string>>();
  const recorded: Array<{ ownerId: string; jobId: string; delta: UsageDelta }> = [];
  return {
    recorded,
    async add(ownerId: string, jobId: string, delta: UsageDelta) {
      recorded.push({ ownerId, jobId, delta });
      owners.set(ownerId, (owners.get(ownerId) ?? new Set()).add(jobId));
      const current = jobs.get(jobId) ?? zero();
      const updated: UsageMetrics = {
        modelCalls: current.modelCalls + (delta.modelCalls ?? 0),
        modelTokensIn: current.modelTokensIn + (delta.modelTokensIn ?? 0),
        modelTokensOut: current.modelTokensOut + (delta.modelTokensOut ?? 0),
        imageGenerations: current.imageGenerations + (delta.imageGenerations ?? 0),
        renderCount: current.renderCount + (delta.renderCount ?? 0),
        renderCpuMs: current.renderCpuMs + (delta.renderCpuMs ?? 0),
      };
      jobs.set(jobId, updated);
      return { ...updated };
    },
    async usage(jobId: string) { return { ...(jobs.get(jobId) ?? zero()) }; },
    async activeUsageForOwner(ownerId: string) {
      const total = zero();
      for (const jobId of owners.get(ownerId) ?? []) {
        const metrics = jobs.get(jobId);
        if (!metrics) continue;
        total.modelCalls += metrics.modelCalls;
        total.modelTokensIn += metrics.modelTokensIn;
        total.modelTokensOut += metrics.modelTokensOut;
        total.imageGenerations += metrics.imageGenerations;
        total.renderCount += metrics.renderCount;
        total.renderCpuMs += metrics.renderCpuMs;
      }
      return total;
    },
  };
}

describe("usage meter", () => {
  it("records model calls, image generations, and renders as per-job deltas", async () => {
    const store = fakeStore();
    const meter = new UsageMeter(store);
    await meter.recordModelCall("owner-1", "job-1", 120, 45);
    await meter.recordModelCall("owner-1", "job-1", 30, 5);
    await meter.recordImageGeneration("owner-1", "job-1");
    await meter.recordRender("owner-1", "job-1", 250);
    expect(store.recorded).toHaveLength(4);
    expect(store.recorded[0]).toEqual({ ownerId: "owner-1", jobId: "job-1", delta: { modelCalls: 1, modelTokensIn: 120, modelTokensOut: 45 } });
    expect(store.recorded[2]).toEqual({ ownerId: "owner-1", jobId: "job-1", delta: { imageGenerations: 1 } });
    expect(store.recorded[3]).toEqual({ ownerId: "owner-1", jobId: "job-1", delta: { renderCount: 1, renderCpuMs: 250 } });
    await expect(meter.usage("job-1")).resolves.toEqual({ modelCalls: 2, modelTokensIn: 150, modelTokensOut: 50, imageGenerations: 1, renderCount: 1, renderCpuMs: 250 });
  });

  it("flags a job over budget when any counter reaches its cap", async () => {
    const caps: UsageBudgetCaps = { maxModelCalls: 10, maxTokensIn: 1000, maxTokensOut: 1000, maxImageGenerations: 5, maxRenders: 3, maxRenderCpuMs: 60_000 };
    const meter = new UsageMeter(fakeStore(), caps);
    await expect(meter.jobOverBudget("job-1")).resolves.toBe(false);
    await meter.recordModelCall("owner-1", "job-1", 0, 0);
    for (let i = 1; i < 10; i++) await meter.recordModelCall("owner-1", "job-1", 0, 0);
    // At the cap the budget is exhausted.
    await expect(meter.jobOverBudget("job-1")).resolves.toBe(true);
  });

  it("flags an actor over budget from aggregate active-job usage", async () => {
    const caps: UsageBudgetCaps = { maxModelCalls: 3, maxTokensIn: 1_000_000, maxTokensOut: 1_000_000, maxImageGenerations: 100, maxRenders: 100, maxRenderCpuMs: 1_000_000 };
    const store = fakeStore();
    const meter = new UsageMeter(store, caps);
    await meter.recordModelCall("owner-1", "job-1", 0, 0);
    await meter.recordModelCall("owner-1", "job-2", 0, 0);
    await expect(meter.actorOverBudget("owner-1")).resolves.toBe(false);
    await meter.recordModelCall("owner-1", "job-2", 0, 0);
    await expect(meter.actorOverBudget("owner-1")).resolves.toBe(true);
    await expect(meter.actorOverBudget("owner-2")).resolves.toBe(false);
  });

  it("derives caps from env with sane defaults", () => {
    const defaults = usageBudgetCapsFromEnv({});
    expect(defaults.maxModelCalls).toBeGreaterThan(0);
    expect(defaults.maxRenderCpuMs).toBeGreaterThan(0);
    const caps = usageBudgetCapsFromEnv({ KIKO_JOB_MAX_MODEL_CALLS: "50", KIKO_JOB_MAX_IMAGE_GENERATIONS: "7" });
    expect(caps.maxModelCalls).toBe(50);
    expect(caps.maxImageGenerations).toBe(7);
    // Untouched knobs keep their defaults; invalid values fall back too.
    expect(caps.maxTokensIn).toBe(defaults.maxTokensIn);
    expect(usageBudgetCapsFromEnv({ KIKO_JOB_MAX_RENDERS: "not-a-number" }).maxRenders).toBe(defaults.maxRenders);
    expect(usageBudgetCapsFromEnv({ KIKO_JOB_MAX_MODEL_CALLS: "0" }).maxModelCalls).toBe(defaults.maxModelCalls);
  });

  it("reports a single counter over its cap", () => {
    const caps: UsageBudgetCaps = { maxModelCalls: 10, maxTokensIn: 1000, maxTokensOut: 1000, maxImageGenerations: 5, maxRenders: 3, maxRenderCpuMs: 60_000 };
    expect(exceedsCaps({ ...zero(), renderCpuMs: 60_000 }, caps)).toBe(true);
    expect(exceedsCaps({ ...zero(), imageGenerations: 4 }, caps)).toBe(false);
  });
});

describe("memory metering store", () => {
  it("accumulates counters per job and aggregates active usage per owner", async () => {
    const completed = new Set<string>();
    const store = new MemoryUsageMeter(async (jobId) => completed.has(jobId));
    await store.add("owner-1", "job-1", { modelCalls: 2, modelTokensIn: 100, modelTokensOut: 20 });
    await store.add("owner-1", "job-1", { modelCalls: 1 });
    await store.add("owner-1", "job-2", { imageGenerations: 3 });
    await store.add("owner-2", "job-3", { modelCalls: 9 });
    await expect(store.usage("job-1")).resolves.toEqual({ modelCalls: 3, modelTokensIn: 100, modelTokensOut: 20, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 });
    await expect(store.usage("unknown-job")).resolves.toEqual(zero());
    await expect(store.activeUsageForOwner("owner-1")).resolves.toMatchObject({ modelCalls: 3, imageGenerations: 3 });
    completed.add("job-1");
    await expect(store.activeUsageForOwner("owner-1")).resolves.toMatchObject({ modelCalls: 0, imageGenerations: 3 });
    await expect(store.activeUsageForOwner("owner-2")).resolves.toMatchObject({ modelCalls: 9 });
    await expect(store.activeUsageForOwner("owner-unknown")).resolves.toEqual(zero());
  });
});

describe("usage policy budget hooks", () => {
  const limits = { maxActiveJobs: 5, maxJobsPerWindow: 5, windowMs: 60_000, maxRetries: 2 };

  it("refuses to start jobs or retry while the actor is over budget", async () => {
    const meter = new UsageMeter(fakeStore(), { maxModelCalls: 1, maxTokensIn: 1000, maxTokensOut: 1000, maxImageGenerations: 100, maxRenders: 100, maxRenderCpuMs: 100_000 });
    await meter.recordModelCall("owner-1", "job-1", 0, 0);
    const policy = new InMemoryUsagePolicy(limits, Date.now, meter);
    await expect(policy.canStartJob("owner-1")).resolves.toBe(false);
    await expect(policy.canRetry("job-1", "render")).resolves.toBe(false);
    await expect(policy.canStartJob("owner-2")).resolves.toBe(true);
  });

  it("keeps quota-only behavior when no budget is wired", async () => {
    const policy = new InMemoryUsagePolicy(limits);
    await expect(policy.canStartJob("owner-1")).resolves.toBe(true);
    await expect(policy.canRetry("job-1", "render")).resolves.toBe(true);
  });
});
