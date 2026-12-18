/** Per-job usage counters persisted alongside the job (guide_jobs.usage_metrics). */
export type UsageMetrics = {
  modelCalls: number;
  modelTokensIn: number;
  modelTokensOut: number;
  imageGenerations: number;
  renderCount: number;
  renderCpuMs: number;
};

/** Increment for a subset of the counters; omitted counters add zero. */
export type UsageDelta = Partial<UsageMetrics>;

export interface MeteringService {
  /** Adds usage to a job's counters and returns the job's updated totals. */
  add(ownerId: string, jobId: string, delta: UsageDelta): Promise<UsageMetrics>;
  /** Returns a job's usage totals (zeros for a job that has not metered anything). */
  usage(jobId: string): Promise<UsageMetrics>;
  /** Aggregates usage across the owner's active (non-terminal) jobs. */
  activeUsageForOwner(ownerId: string): Promise<UsageMetrics>;
}
