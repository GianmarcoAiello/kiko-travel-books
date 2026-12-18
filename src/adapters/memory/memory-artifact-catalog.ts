import type { ArtifactCatalog } from "@/ports/persistence";
import type { ArtifactManifest, ArtifactManifestInput, ArtifactStatus } from "@/domain/artifacts";
export class MemoryArtifactCatalog implements ArtifactCatalog {
  private readonly manifests = new Map<string, ArtifactManifest>(); private readonly idem = new Map<string, string>();
  async createManifest(input: ArtifactManifestInput): Promise<ArtifactManifest> { const key = `${input.ownerId}:${input.jobId}:${input.idempotencyKey}`; const prior = this.idem.get(key); if (prior) return this.manifests.get(prior)!; const id = input.id ?? crypto.randomUUID(); const now = new Date().toISOString(); const manifest = { ...input, id, status: "created" as const, createdAt: now, updatedAt: now }; this.manifests.set(id, manifest); this.idem.set(key, id); return this.copy(manifest); }
  async findByIdempotency(ownerId: string, jobId: string, idempotencyKey: string) { const id = this.idem.get(`${ownerId}:${jobId}:${idempotencyKey}`); return id ? this.getManifest(id) : null; }
  async getManifest(id: string) { const m = this.manifests.get(id); return m ? this.copy(m) : null; }
  async listForJob(jobId: string) { return [...this.manifests.values()].filter(m => m.jobId === jobId).map(m => this.copy(m)); }
  async markAvailable(id: string) { return this.change(id, "available", ["created", "validating"]); }
  async markFailed(id: string) { return this.change(id, "failed", ["created", "validating"]); }
  async markQuarantined(id: string) { return this.change(id, "quarantined", ["failed", "validating"]); }
  async markDeleted(id: string) { return this.change(id, "deleted", ["created", "failed", "quarantined", "superseded", "deleted"]); }
  async supersede(oldId: string, replacementId: string) { const old = this.require(oldId); const replacement = this.require(replacementId); if (old.ownerId !== replacement.ownerId || old.jobId !== replacement.jobId) throw new Error("artifacts must share owner and job"); if (old.status === "superseded" && old.replacementId === replacementId) return; if (old.status !== "available" || replacement.status !== "available") throw new Error("only available artifacts can be superseded"); this.store({ ...old, status: "superseded", replacementId }); }
  private change(id: string, status: ArtifactStatus, allowed: ArtifactStatus[]) { const m = this.require(id); if (m.status === status) return this.copy(m); if (!allowed.includes(m.status)) throw new Error(`cannot transition artifact from ${m.status} to ${status}`); const updated = { ...m, status, updatedAt: new Date().toISOString() }; this.store(updated); return this.copy(updated); }
  private store(m: ArtifactManifest) { this.manifests.set(m.id, m); } private require(id: string) { const m = this.manifests.get(id); if (!m) throw new Error(`artifact not found: ${id}`); return m; } private copy(m: ArtifactManifest): ArtifactManifest { return { ...m }; }
}
