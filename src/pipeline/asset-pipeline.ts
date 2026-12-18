import type { AssetRequirement, ValidationReport } from "@/domain/contracts";

export type AssetReference = {
  artifactId: string; requirementId: string; kind: string; stopId?: string;
  semanticSubject: string; styleVersion: string; outputKind: string; ageBand: string;
  width: number; height: number; resolutionDpi: number; hasAlpha: boolean;
  fileSizeBytes: number; contentType: string; bytes: Uint8Array;
};
export type GeneratedAsset = AssetReference;
export interface AssetCatalog { findCompatible(requirement: AssetRequirement): Promise<AssetReference | null>; catalogGenerated?(asset: AssetReference): Promise<void>; }
export interface AssetGenerator { generate(requirement: AssetRequirement): Promise<GeneratedAsset>; }
export interface AssetInspector { inspect(asset: GeneratedAsset, requirement?: AssetRequirement): Promise<ValidationReport>; }
export interface ArtifactService { writeAsset(input: { ownerId: string; jobId: string; requirement: AssetRequirement; asset: GeneratedAsset; idempotencyKey: string }): Promise<AssetReference>; }
export type AssetPipelineDependencies = { catalog: AssetCatalog; generator: AssetGenerator; inspector: AssetInspector; artifacts: ArtifactService; ownerId?: string; jobId?: string };
export type AssetManifest = { references: AssetReference[]; generatedReferences: AssetReference[]; validationStatus: "passed" | "failed" };

export async function resolveAssets(requirements: AssetRequirement[], dependencies: AssetPipelineDependencies): Promise<AssetManifest> {
  const references: AssetReference[] = [];
  const generatedReferences: AssetReference[] = [];
  for (const requirement of requirements) {
    const existing = await dependencies.catalog.findCompatible(requirement);
    if (existing) {
      const report = await dependencies.inspector.inspect(existing, requirement);
      if (report.status !== "passed") throw new Error(`Asset validation failed for ${requirement.id}`);
      references.push(existing); continue;
    }
    const generated = await dependencies.generator.generate(requirement);
    const report = await dependencies.inspector.inspect(generated, requirement);
    if (report.status !== "passed") throw new Error(`Asset validation failed for ${requirement.id}`);
    const persisted = await dependencies.artifacts.writeAsset({ ownerId: dependencies.ownerId ?? "unknown-owner", jobId: dependencies.jobId ?? "unknown-job", requirement, asset: generated, idempotencyKey: `asset:${requirement.id}` });
    await dependencies.catalog.catalogGenerated?.(persisted);
    references.push(persisted); generatedReferences.push(persisted);
  }
  return { references, generatedReferences, validationStatus: "passed" };
}
