import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { ArtifactCatalog } from "@/ports/persistence";
import type { ArtifactManifest, ArtifactManifestInput, ArtifactStatus } from "@/domain/artifacts";

type Row = Record<string, unknown>;
const iso = (value: unknown): string => (value instanceof Date ? value.toISOString() : String(value));

function mapManifest(row: Row): ArtifactManifest {
  const manifest: ArtifactManifest = {
    id: String(row.id),
    ownerId: String(row.owner_id),
    jobId: String(row.job_id),
    kind: String(row.kind),
    storageKey: String(row.storage_key),
    contentType: String(row.content_type),
    size: Number(row.size),
    status: row.status as ArtifactStatus,
    idempotencyKey: String(row.idempotency_key),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
  if (row.replacement_id != null) manifest.replacementId = String(row.replacement_id);
  if (row.dependency_ids != null) manifest.dependencyIds = row.dependency_ids as string[];
  if (row.step_key != null) manifest.stepKey = String(row.step_key);
  if (row.expires_at != null) manifest.expiresAt = iso(row.expires_at);
  return manifest;
}

export class NeonArtifactCatalog implements ArtifactCatalog {
  private readonly sql: NeonQueryFunction<false, false>;

  constructor(connectionString?: string) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for NeonArtifactCatalog");
    this.sql = neon(url);
  }

  async createManifest(input: ArtifactManifestInput): Promise<ArtifactManifest> {
    const id = input.id ?? crypto.randomUUID();
    const now = new Date().toISOString();
    const inserted = await this.sql`
      INSERT INTO artifact_manifests
        (id, owner_id, job_id, kind, storage_key, content_type, size, status, idempotency_key, created_at, updated_at, replacement_id, dependency_ids, step_key, expires_at)
      VALUES (${id}, ${input.ownerId}, ${input.jobId}, ${input.kind}, ${input.storageKey}, ${input.contentType}, ${input.size}, 'created', ${input.idempotencyKey}, ${now}, ${now}, ${input.replacementId ?? null}, ${input.dependencyIds ? JSON.stringify(input.dependencyIds) : null}::jsonb, ${input.stepKey ?? null}, ${input.expiresAt ?? null})
      ON CONFLICT (owner_id, job_id, idempotency_key) DO NOTHING
      RETURNING *`;
    if (inserted.length > 0) return mapManifest(inserted[0]!);
    const existing = await this.findByIdempotency(input.ownerId, input.jobId, input.idempotencyKey);
    if (!existing) throw new Error(`manifest not found after idempotent insert: ${input.idempotencyKey}`);
    return existing;
  }

  async findByIdempotency(ownerId: string, jobId: string, idempotencyKey: string): Promise<ArtifactManifest | null> {
    const rows = await this.sql`
      SELECT * FROM artifact_manifests
      WHERE owner_id = ${ownerId} AND job_id = ${jobId} AND idempotency_key = ${idempotencyKey}`;
    return rows.length > 0 ? mapManifest(rows[0]!) : null;
  }

  async getManifest(artifactId: string): Promise<ArtifactManifest | null> {
    const rows = await this.sql`SELECT * FROM artifact_manifests WHERE id = ${artifactId}`;
    return rows.length > 0 ? mapManifest(rows[0]!) : null;
  }

  async listForJob(jobId: string): Promise<ArtifactManifest[]> {
    const rows = await this.sql`SELECT * FROM artifact_manifests WHERE job_id = ${jobId} ORDER BY created_at, id`;
    return rows.map(mapManifest);
  }

  async markAvailable(artifactId: string): Promise<ArtifactManifest> { return this.change(artifactId, "available", ["created", "validating"]); }
  async markFailed(artifactId: string): Promise<ArtifactManifest> { return this.change(artifactId, "failed", ["created", "validating"]); }
  async markQuarantined(artifactId: string): Promise<ArtifactManifest> { return this.change(artifactId, "quarantined", ["failed", "validating"]); }
  async markDeleted(artifactId: string): Promise<ArtifactManifest> { return this.change(artifactId, "deleted", ["created", "failed", "quarantined", "superseded", "deleted"]); }

  async supersede(oldId: string, replacementId: string): Promise<void> {
    const [oldManifest, replacement] = await Promise.all([this.getManifest(oldId), this.getManifest(replacementId)]);
    if (!oldManifest) throw new Error(`artifact not found: ${oldId}`);
    if (!replacement) throw new Error(`artifact not found: ${replacementId}`);
    if (oldManifest.ownerId !== replacement.ownerId || oldManifest.jobId !== replacement.jobId) throw new Error("artifacts must share owner and job");
    if (oldManifest.status === "superseded" && oldManifest.replacementId === replacementId) return;
    if (oldManifest.status !== "available" || replacement.status !== "available") throw new Error("only available artifacts can be superseded");
    const rows = await this.sql`
      UPDATE artifact_manifests
      SET status = 'superseded', replacement_id = ${replacementId}, updated_at = ${new Date().toISOString()}
      WHERE id = ${oldId} AND status = 'available'
      RETURNING *`;
    if (rows.length === 0) throw new Error("only available artifacts can be superseded");
  }

  // Allowed source statuses are adapter-owned enum constants, so they are
  // inlined as literals; every other value is a bound parameter.
  private async change(artifactId: string, status: ArtifactStatus, allowed: readonly ArtifactStatus[]): Promise<ArtifactManifest> {
    const rows = await this.sql.query(
      `UPDATE artifact_manifests
       SET status = $1, updated_at = $2
       WHERE id = $3 AND (status IN (${allowed.map((source) => `'${source}'`).join(", ")}) OR status = $1)
       RETURNING *`,
      [status, new Date().toISOString(), artifactId],
    );
    if (rows.length > 0) return mapManifest(rows[0]!);
    const manifest = await this.getManifest(artifactId);
    if (!manifest) throw new Error(`artifact not found: ${artifactId}`);
    throw new Error(`cannot transition artifact from ${manifest.status} to ${status}`);
  }
}
