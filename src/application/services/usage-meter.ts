import type { MeteringService, UsageMetrics } from "@/ports/metering";

export type UsageBudgetCaps = {
  maxModelCalls: number;
  maxTokensIn: number;
  maxTokensOut: number;
  maxImageGenerations: number;
  maxRenders: number;
  maxRenderCpuMs: number;
};

/** Sane per-job budget defaults; each knob is overridable via its KIKO_JOB_MAX_* env var. */
export const DEFAULT_USAGE_CAPS: UsageBudgetCaps = {
  maxModelCalls: 200,
  maxTokensIn: 1_000_000,
  maxTokensOut: 200_000,
  maxImageGenerations: 60,
  maxRenders: 20,
  maxRenderCpuMs: 600_000,
};

/** Invalid or non-positive values fall back to the default instead of disabling the cap. */
const positiveCap = (raw: string | undefined, fallback: number): number => {
  const value = raw === undefined ? fallback : Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};

/** Budget caps for a single job, sourced from env (KIKO_JOB_MAX_MODEL_CALLS et al.). */
export function usageBudgetCapsFromEnv(env: Partial<NodeJS.ProcessEnv> = process.env): UsageBudgetCaps {
  return {
    maxModelCalls: positiveCap(env.KIKO_JOB_MAX_MODEL_CALLS, DEFAULT_USAGE_CAPS.maxModelCalls),
    maxTokensIn: positiveCap(env.KIKO_JOB_MAX_TOKENS_IN, DEFAULT_USAGE_CAPS.maxTokensIn),
    maxTokensOut: positiveCap(env.KIKO_JOB_MAX_TOKENS_OUT, DEFAULT_USAGE_CAPS.maxTokensOut),
    maxImageGenerations: positiveCap(env.KIKO_JOB_MAX_IMAGE_GENERATIONS, DEFAULT_USAGE_CAPS.maxImageGenerations),
    maxRenders: positiveCap(env.KIKO_JOB_MAX_RENDERS, DEFAULT_USAGE_CAPS.maxRenders),
    maxRenderCpuMs: positiveCap(env.KIKO_JOB_MAX_RENDER_CPU_MS, DEFAULT_USAGE_CAPS.maxRenderCpuMs),
  };
}

/** A counter at or above its cap means the budget is exhausted. */
export function exceedsCaps(usage: UsageMetrics, caps: UsageBudgetCaps): boolean {
  return usage.modelCalls >= caps.maxModelCalls
    || usage.modelTokensIn >= caps.maxTokensIn
    || usage.modelTokensOut >= caps.maxTokensOut
    || usage.imageGenerations >= caps.maxImageGenerations
    || usage.renderCount >= caps.maxRenders
    || usage.renderCpuMs >= caps.maxRenderCpuMs;
}

/**
 * Application service over the MeteringService port: records per-job usage and
 * answers the budget questions the usage policy consults. Satisfies the
 * UsagePolicy budget hook structurally (jobOverBudget / actorOverBudget).
 */
export class UsageMeter {
  constructor(private readonly metering: MeteringService, private readonly caps: UsageBudgetCaps = usageBudgetCapsFromEnv()) {}

  recordModelCall(ownerId: string, jobId: string, tokensIn = 0, tokensOut = 0): Promise<UsageMetrics> {
    return this.metering.add(ownerId, jobId, { modelCalls: 1, modelTokensIn: tokensIn, modelTokensOut: tokensOut });
  }
  recordImageGeneration(ownerId: string, jobId: string): Promise<UsageMetrics> {
    return this.metering.add(ownerId, jobId, { imageGenerations: 1 });
  }
  recordRender(ownerId: string, jobId: string, cpuMs = 0): Promise<UsageMetrics> {
    return this.metering.add(ownerId, jobId, { renderCount: 1, renderCpuMs: cpuMs });
  }
  usage(jobId: string): Promise<UsageMetrics> { return this.metering.usage(jobId); }

  /** Whether this job's usage has reached a budget cap. */
  async jobOverBudget(jobId: string): Promise<boolean> {
    return exceedsCaps(await this.metering.usage(jobId), this.caps);
  }

  /** Whether the actor's aggregate active-job usage has reached a budget cap. */
  async actorOverBudget(actorId: string): Promise<boolean> {
    return exceedsCaps(await this.metering.activeUsageForOwner(actorId), this.caps);
  }
}
