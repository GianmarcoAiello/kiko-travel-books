import type { MeteringService, UsageDelta, UsageMetrics } from "@/ports/metering";

const zeroMetrics = (): UsageMetrics => ({ modelCalls: 0, modelTokensIn: 0, modelTokensOut: 0, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 });

/**
 * In-memory MeteringService. Liveness for the active-usage aggregate is
 * delegated to an injected predicate (the meter does not own job lifecycle
 * knowledge); without one every metered job counts as active.
 */
export class MemoryUsageMeter implements MeteringService {
  private readonly metrics = new Map<string, UsageMetrics>();
  private readonly ownerJobs = new Map<string, Set<string>>();

  constructor(private readonly isTerminal: (jobId: string) => Promise<boolean> = async () => false) {}

  async add(ownerId: string, jobId: string, delta: UsageDelta): Promise<UsageMetrics> {
    const current = this.metrics.get(jobId) ?? zeroMetrics();
    const updated: UsageMetrics = {
      modelCalls: current.modelCalls + (delta.modelCalls ?? 0),
      modelTokensIn: current.modelTokensIn + (delta.modelTokensIn ?? 0),
      modelTokensOut: current.modelTokensOut + (delta.modelTokensOut ?? 0),
      imageGenerations: current.imageGenerations + (delta.imageGenerations ?? 0),
      renderCount: current.renderCount + (delta.renderCount ?? 0),
      renderCpuMs: current.renderCpuMs + (delta.renderCpuMs ?? 0),
    };
    this.metrics.set(jobId, updated);
    this.ownerJobs.set(ownerId, (this.ownerJobs.get(ownerId) ?? new Set()).add(jobId));
    return { ...updated };
  }

  async usage(jobId: string): Promise<UsageMetrics> {
    return { ...(this.metrics.get(jobId) ?? zeroMetrics()) };
  }

  async activeUsageForOwner(ownerId: string): Promise<UsageMetrics> {
    const total = zeroMetrics();
    for (const jobId of this.ownerJobs.get(ownerId) ?? []) {
      if (await this.isTerminal(jobId)) continue;
      const metrics = this.metrics.get(jobId);
      if (!metrics) continue;
      total.modelCalls += metrics.modelCalls;
      total.modelTokensIn += metrics.modelTokensIn;
      total.modelTokensOut += metrics.modelTokensOut;
      total.imageGenerations += metrics.imageGenerations;
      total.renderCount += metrics.renderCount;
      total.renderCpuMs += metrics.renderCpuMs;
    }
    return total;
  }
}
