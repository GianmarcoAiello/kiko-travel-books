import type { GuideJobRepository } from "@/ports/persistence";
import type { GuideJob, JobEvent } from "@/domain/guide-job";
import { transitionJob } from "@/domain/guide-job";
import { ConcurrentTransitionError } from "@/domain/errors";

export { ConcurrentTransitionError };

export class MemoryJobRepository implements GuideJobRepository {
  private readonly jobs = new Map<string, GuideJob>();
  async create(job: GuideJob): Promise<GuideJob> { if (this.jobs.has(job.id)) return this.jobs.get(job.id)!; this.jobs.set(job.id, job); return job; }
  async getById(jobId: string): Promise<GuideJob | null> { return this.jobs.get(jobId) ?? null; }
  async transition(jobId: string, event: JobEvent, expectedVersion: number): Promise<GuideJob> {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`job not found: ${jobId}`);
    if (job.version !== expectedVersion) throw new ConcurrentTransitionError();
    const updated = transitionJob(job, event); this.jobs.set(jobId, updated); return updated;
  }
  async update(job: GuideJob): Promise<GuideJob> {
    const current = this.jobs.get(job.id);
    if (!current) throw new Error(`job not found: ${job.id}`);
    if (current.version !== job.version) throw new ConcurrentTransitionError();
    const updated: GuideJob = { ...job, version: job.version + 1, updatedAt: new Date().toISOString() };
    this.jobs.set(job.id, updated); return updated;
  }
}
