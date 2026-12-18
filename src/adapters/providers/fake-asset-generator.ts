import type { AssetRequirement } from "@/domain/contracts";
import type { GeneratedAsset, AssetGenerator } from "@/pipeline/asset-pipeline";
export class FakeAssetGenerator implements AssetGenerator {
  readonly calls: AssetRequirement[] = [];
  constructor(private readonly overrides: Partial<GeneratedAsset> = {}) {}
  async generate(requirement: AssetRequirement): Promise<GeneratedAsset> {
    this.calls.push(requirement);
    return { artifactId: requirement.id, requirementId: requirement.id, kind: requirement.kind, ...(requirement.stopId ? { stopId: requirement.stopId } : {}), semanticSubject: requirement.semanticSubject ?? requirement.id, styleVersion: requirement.styleVersion ?? "kiko-v1", outputKind: requirement.outputKind ?? "png", ageBand: requirement.ageBand ?? "6-8", width: 1200, height: 900, resolutionDpi: 300, hasAlpha: true, fileSizeBytes: 3, contentType: "image/png", bytes: new Uint8Array([1, 2, 3]), ...this.overrides };
  }
}
