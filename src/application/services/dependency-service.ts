import type { ArtifactManifest } from "@/domain/artifacts";
import type { ArtifactCatalog } from "@/ports/persistence";

/** Returns the transitive, downstream artifacts invalidated by a changed input. */
export function invalidateDependents(changedArtifactId: string, artifacts: ArtifactManifest[] = []): string[] {
  const invalidated = new Set<string>();
  let frontier = [changedArtifactId];
  while (frontier.length) {
    const next: string[] = [];
    for (const artifact of artifacts) {
      if (invalidated.has(artifact.id) || !artifact.dependencyIds?.some(id => frontier.includes(id))) continue;
      invalidated.add(artifact.id); next.push(artifact.id);
    }
    frontier = next;
  }
  return [...invalidated];
}

export class DependencyService {
  constructor(private readonly catalog: ArtifactCatalog) {}
  async invalidateDependents(changedArtifactId: string, jobId: string): Promise<string[]> {
    const artifacts = await this.catalog.listForJob(jobId);
    const dependentIds = invalidateDependents(changedArtifactId, artifacts);
    for (const dependentId of dependentIds) {
      const dependent = await this.catalog.getManifest(dependentId);
      if (dependent?.status === "available") await this.catalog.markFailed(dependentId);
    }
    return dependentIds;
  }
}
