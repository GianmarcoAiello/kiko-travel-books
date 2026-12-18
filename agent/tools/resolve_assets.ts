import { defineTool } from "eve/tools";
import { z } from "zod";
import type { GuidePlan } from "@/domain/contracts";
import { validateAsset } from "@/validation/asset-validator";
import { resolveAssets } from "@/pipeline/asset-pipeline";
import type { AssetReference } from "@/pipeline/asset-pipeline";
import {
  artifactService,
  assetCatalog,
  findManifest,
  getGenerationSession,
  imageAssetGenerator,
  loadPayload,
  persistedArtifact,
  rememberManifest,
  stepIdempotencyKey,
} from "../lib/generation-runtime";

type ReferenceSummary = {
  artifactId: string;
  requirementId: string;
  kind: string;
  stopId?: string;
  width: number;
  height: number;
  resolutionDpi: number;
  contentType: string;
  fileSizeBytes: number;
};

const summarize = ({ bytes: _bytes, ...summary }: AssetReference): ReferenceSummary => summary;

export default defineTool({
  description:
    "Generate (or reuse) every destination illustration required by the guide plan through " +
    "the real image provider, validating each against print constraints. Persists one artifact " +
    "per illustration plus an asset-manifest summary. Requires generate_guide_plan first.",
  inputSchema: z.object({ jobId: z.string().min(1) }),
  outputSchema: z.object({
    jobId: z.string(),
    artifactId: z.string(),
    reused: z.boolean(),
    totalReferences: z.number(),
    generatedCount: z.number(),
    validationStatus: z.enum(["passed", "failed"]),
  }),
  async execute({ jobId }) {
    const session = getGenerationSession(jobId);
    const planManifest = findManifest(session, "guide-plan");
    if (!planManifest) throw new Error(`No guide-plan artifact for job "${jobId}". Call generate_guide_plan first.`);
    const plan = await loadPayload<GuidePlan>(session, planManifest.id, planManifest);

    const resolved = await resolveAssets(plan.assets, {
      catalog: assetCatalog,
      generator: imageAssetGenerator(),
      inspector: {
        inspect: async (asset, requirement) => validateAsset(asset, requirement?.printConstraints, requirement),
      },
      artifacts: artifactService,
      ownerId: session.job.ownerId,
      jobId: session.job.id,
    });

    const idempotencyKey = stepIdempotencyKey(session, "assets");
    const prior = await persistedArtifact(jobId, idempotencyKey);
    const manifest = prior ?? (await artifactService.writeArtifact(
      {
        ownerId: session.job.ownerId,
        jobId: session.job.id,
        kind: "asset-manifest",
        idempotencyKey,
        contentType: "application/json",
        dependencyIds: [planManifest.id],
        stepKey: "assets",
      },
      new TextEncoder().encode(JSON.stringify({ references: resolved.references.map(summarize) })),
    ));
    rememberManifest(session, manifest);

    return {
      jobId: session.job.id,
      artifactId: manifest.id,
      reused: Boolean(prior),
      totalReferences: resolved.references.length,
      generatedCount: resolved.generatedReferences.length,
      validationStatus: resolved.validationStatus,
    };
  },
});
