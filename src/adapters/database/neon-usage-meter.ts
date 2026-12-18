import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { MeteringService, UsageDelta, UsageMetrics } from "@/ports/metering";

type Row = Record<string, unknown>;

const COUNTERS = ["modelCalls", "modelTokensIn", "modelTokensOut", "imageGenerations", "renderCount", "renderCpuMs"] as const;

function zero(): UsageMetrics { return { modelCalls: 0, modelTokensIn: 0, modelTokensOut: 0, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 }; }

/** Stored payloads use the UsageMetrics key names verbatim inside the jsonb document. */
function fromJsonb(value: unknown): UsageMetrics {
  const metrics = zero();
  if (value && typeof value === "object") {
    for (const counter of COUNTERS) {
      const parsed = Number((value as Record<string, unknown>)[counter]);
      if (Number.isFinite(parsed)) metrics[counter] = parsed;
    }
  }
  return metrics;
}

export class NeonUsageMeter implements MeteringService {
  private readonly sql: NeonQueryFunction<false, false>;

  constructor(connectionString?: string) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for NeonUsageMeter");
    this.sql = neon(url);
  }

  async add(ownerId: string, jobId: string, delta: UsageDelta): Promise<UsageMetrics> {
    const rows = await this.sql`
      UPDATE guide_jobs SET usage_metrics = jsonb_build_object(
        'modelCalls', COALESCE((usage_metrics->>'modelCalls')::double precision, 0) + ${delta.modelCalls ?? 0},
        'modelTokensIn', COALESCE((usage_metrics->>'modelTokensIn')::double precision, 0) + ${delta.modelTokensIn ?? 0},
        'modelTokensOut', COALESCE((usage_metrics->>'modelTokensOut')::double precision, 0) + ${delta.modelTokensOut ?? 0},
        'imageGenerations', COALESCE((usage_metrics->>'imageGenerations')::double precision, 0) + ${delta.imageGenerations ?? 0},
        'renderCount', COALESCE((usage_metrics->>'renderCount')::double precision, 0) + ${delta.renderCount ?? 0},
        'renderCpuMs', COALESCE((usage_metrics->>'renderCpuMs')::double precision, 0) + ${delta.renderCpuMs ?? 0})
      WHERE id = ${jobId}
      RETURNING usage_metrics`;
    if (rows.length === 0) throw new Error(`job not found: ${jobId}`);
    return fromJsonb(rows[0]!.usage_metrics);
  }

  async usage(jobId: string): Promise<UsageMetrics> {
    const rows = await this.sql`SELECT usage_metrics FROM guide_jobs WHERE id = ${jobId}`;
    if (rows.length === 0) throw new Error(`job not found: ${jobId}`);
    return fromJsonb(rows[0]!.usage_metrics);
  }

  async activeUsageForOwner(ownerId: string): Promise<UsageMetrics> {
    // Only terminal statuses stop counting; draft jobs are excluded because they
    // have not started generating. The status set is adapter-owned, so it is
    // inlined as literals. (Mirrors how routes move a job out of draft before
    // generation begins.)
    const rows = await this.sql`
      SELECT
        COALESCE(SUM((usage_metrics->>'modelCalls')::double precision), 0) AS "modelCalls",
        COALESCE(SUM((usage_metrics->>'modelTokensIn')::double precision), 0) AS "modelTokensIn",
        COALESCE(SUM((usage_metrics->>'modelTokensOut')::double precision), 0) AS "modelTokensOut",
        COALESCE(SUM((usage_metrics->>'imageGenerations')::double precision), 0) AS "imageGenerations",
        COALESCE(SUM((usage_metrics->>'renderCount')::double precision), 0) AS "renderCount",
        COALESCE(SUM((usage_metrics->>'renderCpuMs')::double precision), 0) AS "renderCpuMs"
      FROM guide_jobs
      WHERE owner_id = ${ownerId} AND status NOT IN ('draft', 'ready', 'failed', 'cancelled')`;
    return mapMetrics(rows[0]!);
  }
}

function mapMetrics(row: Row): UsageMetrics {
  return {
    modelCalls: Number(row.modelCalls ?? 0),
    modelTokensIn: Number(row.modelTokensIn ?? 0),
    modelTokensOut: Number(row.modelTokensOut ?? 0),
    imageGenerations: Number(row.imageGenerations ?? 0),
    renderCount: Number(row.renderCount ?? 0),
    renderCpuMs: Number(row.renderCpuMs ?? 0),
  };
}
