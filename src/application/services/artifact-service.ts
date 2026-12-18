import type { ArtifactManifest, ArtifactManifestInput } from "@/domain/artifacts";
import type { ArtifactCatalog } from "@/ports/persistence";
import type { AssetRequirement } from "@/domain/contracts";
import type { GeneratedAsset, AssetReference } from "@/pipeline/asset-pipeline";
import { namespaceFor, type BlobStore } from "@/ports/storage";
export type WriteArtifactInput = Pick<ArtifactManifestInput, "ownerId" | "jobId" | "kind" | "idempotencyKey"> & Partial<Pick<ArtifactManifestInput, "contentType" | "dependencyIds" | "stepKey">>;
export class ArtifactService {
  constructor(private readonly catalog: ArtifactCatalog, private readonly blobStore: BlobStore, private readonly namespace: { environment: string }) {}
  async readArtifact(artifact: ArtifactManifest): Promise<Uint8Array> { return this.blobStore.get(artifact.storageKey); }
  async listForJob(jobId: string): Promise<ArtifactManifest[]> { return this.catalog.listForJob(jobId); }
  async writeAsset(input: { ownerId: string; jobId: string; requirement: AssetRequirement; asset: GeneratedAsset; idempotencyKey: string }): Promise<AssetReference> {
    const manifest = await this.writeArtifact({ ownerId: input.ownerId, jobId: input.jobId, kind: input.requirement.kind, idempotencyKey: input.idempotencyKey, contentType: input.asset.contentType }, input.asset.bytes);
    return { ...input.asset, artifactId: manifest.id, requirementId: input.requirement.id, fileSizeBytes: manifest.size };
  }
  async writeArtifact(input: WriteArtifactInput, content: Uint8Array): Promise<ArtifactManifest> {
    const existing = await this.catalog.findByIdempotency?.(input.ownerId, input.jobId, input.idempotencyKey);
    if (existing) return existing;
    const artifactId = crypto.randomUUID(); const storageKey = namespaceFor(this.namespace.environment, input.ownerId, input.jobId, artifactId); const contentType = input.contentType ?? "application/octet-stream";
    await this.blobStore.put(storageKey, content, contentType);
    try { const manifest = await this.catalog.createManifest({ ...input, id: artifactId, storageKey, contentType, size: content.byteLength }); return await this.catalog.markAvailable(manifest.id); }
    catch (error) { await this.blobStore.delete(storageKey); throw error; }
  }
}
