import type { AssetRequirement } from "@/domain/contracts";
import type { AssetReference, AssetCatalog } from "@/pipeline/asset-pipeline";
export class MemoryAssetCatalog implements AssetCatalog {
  private assets: AssetReference[] = [];
  async seed(asset: AssetReference): Promise<void> { await this.catalogGenerated(asset); }
  async catalogGenerated(asset: AssetReference): Promise<void> { const index = this.assets.findIndex((item) => item.artifactId === asset.artifactId); if (index >= 0) this.assets[index] = asset; else this.assets.push(asset); }
  async findCompatible(requirement: AssetRequirement): Promise<AssetReference | null> {
    return this.assets.find((asset) => asset.kind === requirement.kind && asset.semanticSubject === requirement.semanticSubject && asset.styleVersion === requirement.styleVersion && asset.outputKind === requirement.outputKind && asset.ageBand === requirement.ageBand && (!requirement.stopId || asset.stopId === requirement.stopId)) ?? null;
  }
}
