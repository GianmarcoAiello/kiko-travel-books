import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { GuideJobRepository } from "@/ports/persistence";
import type { GuideJob, JobEvent } from "@/domain/guide-job";
import { transitionJob } from "@/domain/guide-job";
import { ConcurrentTransitionError } from "@/domain/errors";
import type { GuideRequest } from "@/domain/contracts";
import type { GuidePhase, GuideStatus } from "@/domain/states";

type Row = Record<string, unknown>;
const iso = (value: unknown): string => (value instanceof Date ? value.toISOString() : String(value));

function mapJob(row: Row): GuideJob {
  const job: GuideJob = {
    id: String(row.id),
    ownerId: String(row.owner_id),
    request: row.request as GuideRequest,
    status: row.status as GuideStatus,
    phase: row.phase as GuidePhase,
    version: Number(row.version),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
  if (row.eve_session_id != null) job.eveSessionId = String(row.eve_session_id);
  if (row.eve_run_id != null) job.eveRunId = String(row.eve_run_id);
  if (row.pending_input_request_id != null) job.pendingInputRequestId = String(row.pending_input_request_id);
  return job;
}

export class NeonJobRepository implements GuideJobRepository {
  private readonly sql: NeonQueryFunction<false, false>;

  constructor(connectionString?: string) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for NeonJobRepository");
    this.sql = neon(url);
  }

  async create(job: GuideJob): Promise<GuideJob> {
    const inserted = await this.sql`
      INSERT INTO guide_jobs (id, owner_id, request, status, phase, version, created_at, updated_at, eve_session_id, eve_run_id, pending_input_request_id)
      VALUES (${job.id}, ${job.ownerId}, ${JSON.stringify(job.request)}::jsonb, ${job.status}, ${job.phase}, ${job.version}, ${job.createdAt}, ${job.updatedAt}, ${job.eveSessionId ?? null}, ${job.eveRunId ?? null}, ${job.pendingInputRequestId ?? null})
      ON CONFLICT (id) DO NOTHING
      RETURNING *`;
    if (inserted.length > 0) return mapJob(inserted[0]!);
    const existing = await this.getById(job.id);
    if (!existing) throw new Error(`job not found after idempotent insert: ${job.id}`);
    return existing;
  }

  async getById(jobId: string): Promise<GuideJob | null> {
    const rows = await this.sql`SELECT * FROM guide_jobs WHERE id = ${jobId}`;
    return rows.length > 0 ? mapJob(rows[0]!) : null;
  }

  async transition(jobId: string, event: JobEvent, expectedVersion: number): Promise<GuideJob> {
    const current = await this.getById(jobId);
    if (!current) throw new Error(`job not found: ${jobId}`);
    if (current.version !== expectedVersion) throw new ConcurrentTransitionError();
    const updated = transitionJob(current, event);
    // The version guard makes this safe even if a concurrent writer moved on
    // between the read above and this statement.
    const rows = await this.sql`
      UPDATE guide_jobs
      SET status = ${updated.status}, phase = ${updated.phase}, version = ${updated.version}, updated_at = ${updated.updatedAt}
      WHERE id = ${jobId} AND version = ${expectedVersion}
      RETURNING *`;
    if (rows.length === 0) throw new ConcurrentTransitionError();
    return mapJob(rows[0]!);
  }

  async update(job: GuideJob): Promise<GuideJob> {
    const updatedAt = new Date().toISOString();
    // The version guard makes this safe even if a concurrent writer moved on
    // between the caller's read and this statement.
    const rows = await this.sql`
      UPDATE guide_jobs
      SET status = ${job.status}, phase = ${job.phase}, version = ${job.version + 1}, updated_at = ${updatedAt},
          eve_session_id = ${job.eveSessionId ?? null}, eve_run_id = ${job.eveRunId ?? null}, pending_input_request_id = ${job.pendingInputRequestId ?? null}
      WHERE id = ${job.id} AND version = ${job.version}
      RETURNING *`;
    if (rows.length === 0) throw new ConcurrentTransitionError();
    return mapJob(rows[0]!);
  }
}
