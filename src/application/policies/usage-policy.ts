import { QuotaExceededError } from "@/domain/errors";

export type UsageLimits = { maxActiveJobs: number; maxJobsPerWindow: number; windowMs: number; maxRetries: number; globalMaxActiveJobs?: number };
export type UsageCounter = { active: number; startedAt: number[] };

/**
 * Budget hook consulted by the policy before admitting work. Production wiring
 * passes a UsageMeter; when absent the policy enforces quotas only.
 */
export interface UsageBudget {
  /** Whether the actor's aggregate active-job usage has reached a budget cap. */
  actorOverBudget(actorId: string): Promise<boolean>;
  /** Whether this job's usage has reached a budget cap. */
  jobOverBudget(jobId: string): Promise<boolean>;
}

export interface UsagePolicy {
  canStartJob(actorId: string): Promise<boolean>;
  /** Release one active-job reservation when a job reaches a terminal state. */
  releaseJob(actorId: string): void;
  canRetry(jobId: string, stepKey: string): Promise<boolean>;
}

export class InMemoryUsagePolicy implements UsagePolicy {
  private readonly users = new Map<string, UsageCounter>();
  private globalActive = 0;
  private readonly retries = new Map<string, number>();
  constructor(private readonly limits: UsageLimits, private readonly now: () => number = Date.now, private readonly budget?: UsageBudget) {}
  async canStartJob(actorId: string): Promise<boolean> {
    // An actor whose active jobs have consumed their budget may not start more
    // work until the over-budget jobs reach a terminal state.
    if (this.budget && (await this.budget.actorOverBudget(actorId))) return false;
    const counter = this.users.get(actorId) ?? { active: 0, startedAt: [] };
    const cutoff = this.now() - this.limits.windowMs;
    counter.startedAt = counter.startedAt.filter((time) => time > cutoff);
    if (counter.active >= this.limits.maxActiveJobs || counter.startedAt.length >= this.limits.maxJobsPerWindow || (this.limits.globalMaxActiveJobs !== undefined && this.globalActive >= this.limits.globalMaxActiveJobs)) return false;
    counter.active++; counter.startedAt.push(this.now()); this.users.set(actorId, counter); this.globalActive++; return true;
  }
  releaseJob(actorId: string): void { const counter = this.users.get(actorId); if (counter && counter.active > 0) { counter.active--; this.globalActive = Math.max(0, this.globalActive - 1); } }
  async canRetry(jobId: string, stepKey: string): Promise<boolean> {
    if (this.budget && (await this.budget.jobOverBudget(jobId))) return false;
    const key = `${jobId}:${stepKey}`; const count = this.retries.get(key) ?? 0; if (count >= this.limits.maxRetries) return false; this.retries.set(key, count + 1); return true;
  }
  async assertCanStartJob(actorId: string): Promise<void> { if (!(await this.canStartJob(actorId))) throw new QuotaExceededError("job start quota exceeded"); }
  async assertCanRetry(jobId: string, stepKey: string): Promise<void> { if (!(await this.canRetry(jobId, stepKey))) throw new QuotaExceededError("retry quota exceeded"); }
}
