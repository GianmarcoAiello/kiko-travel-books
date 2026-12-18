import { describe, expect, it, vi } from "vitest";
import type { AssetRequirement } from "@/domain/contracts";
import { resolveAssets } from "@/pipeline/asset-pipeline";
import { MemoryAssetCatalog } from "@/adapters/memory/memory-asset-catalog";
import { FakeAssetGenerator } from "@/adapters/providers/fake-asset-generator";
import { validateAsset } from "@/validation/asset-validator";
import { ArtifactService } from "@/application/services/artifact-service";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";

type Asset = Awaited<ReturnType<FakeAssetGenerator["generate"]>>;
const requirement: AssetRequirement = { schemaVersion: "v1", id: "nara-deer", kind: "destination-illustration", description: "deer", stopId: "nara", semanticSubject: "nara-deer", styleVersion: "kiko-v1", outputKind: "png", ageBand: "6-8", printConstraints: { minWidth: 1000, minHeight: 800, minResolutionDpi: 300, requiresAlpha: true } };
const deps = (catalog: MemoryAssetCatalog, generator: FakeAssetGenerator, artifacts: any = { writeAsset: async ({ asset, requirement }: { asset: Asset; requirement: AssetRequirement }) => ({ ...asset, requirementId: requirement.id }) }) => ({ catalog, generator, inspector: { inspect: async (asset: Asset, req?: AssetRequirement) => validateAsset(asset, req?.printConstraints, req) }, artifacts, ownerId: "owner-1", jobId: "job-1" });

describe("resolveAssets", () => {
  it("reuses a compatible asset and rejects incompatible metadata", async () => {
    const catalog = new MemoryAssetCatalog();
    const generated = await new FakeAssetGenerator().generate(requirement);
    await catalog.seed(generated);
    const generator = new FakeAssetGenerator();
    const result = await resolveAssets([requirement], deps(catalog, generator));
    expect(result.generatedReferences).toEqual([]); expect(generator.calls).toHaveLength(0);
    const incompatible = { ...generated, artifactId: "other", kind: "wrong" };
    await catalog.seed(incompatible);
    expect((await catalog.findCompatible({ ...requirement, id: "other" }))?.kind).toBe("destination-illustration");
  });
  it("catalogs generated assets so the next resolution reuses them", async () => {
    const catalog = new MemoryAssetCatalog(); const generator = new FakeAssetGenerator(); const d = deps(catalog, generator);
    await resolveAssets([requirement], d); await resolveAssets([requirement], d);
    expect(generator.calls).toHaveLength(1);
  });
  it("does not publish assets that fail print constraints", async () => {
    const artifacts = { writeAsset: vi.fn() }; const generator = new FakeAssetGenerator({ width: 10, resolutionDpi: 72, hasAlpha: false });
    await expect(resolveAssets([requirement], { ...deps(new MemoryAssetCatalog(), generator), artifacts })).rejects.toThrow("Asset validation failed");
    expect(artifacts.writeAsset).not.toHaveBeenCalled();
  });
  it("publishes through ArtifactService with stable owner/job/idempotency", async () => {
    const catalog = new MemoryAssetCatalog(); const artifactService = new ArtifactService(new MemoryArtifactCatalog(), new MemoryBlobStore(), { environment: "test" }); const generator = new FakeAssetGenerator();
    const d = deps(catalog, generator, artifactService);
    const first = await resolveAssets([requirement], d); const second = await resolveAssets([requirement], d);
    expect(first.references[0]!.artifactId).toBe(second.references[0]!.artifactId);
    expect(first.references[0]!.artifactId).not.toBe(requirement.id);
  });
});
