import { defineTool } from "eve/tools";
import { z } from "zod";
import type { GuidePlan } from "@/domain/contracts";
import { mapStep } from "@/pipeline/workflow-steps";
import {
  findManifest,
  getGenerationSession,
  loadPayload,
  stepContext,
} from "../lib/generation-runtime";

type MapComposition = { svg: string; labels: string[]; markers: string[]; relationships: string[]; width: number; height: number };

export default defineTool({
  description:
    "Compose the non-navigational illustrated map (SVG) from the guide plan's map brief. " +
    "Persists the map artifact idempotently. Requires generate_guide_plan first.",
  inputSchema: z.object({ jobId: z.string().min(1) }),
  outputSchema: z.object({
    jobId: z.string(),
    artifactId: z.string(),
    reused: z.boolean(),
    width: z.number(),
    height: z.number(),
    markerCount: z.number(),
    relationshipCount: z.number(),
  }),
  async execute({ jobId }) {
    const session = getGenerationSession(jobId);
    const planManifest = findManifest(session, "guide-plan");
    if (!planManifest) throw new Error(`No guide-plan artifact for job "${jobId}". Call generate_guide_plan first.`);
    const plan = await loadPayload<GuidePlan>(session, planManifest.id, planManifest);

    const assetManifest = findManifest(session, "asset-manifest");
    const mapped = await mapStep(
      stepContext(session, assetManifest ? [planManifest.id, assetManifest.id] : [planManifest.id]),
      plan,
    );
    const composition = await loadPayload<MapComposition>(
      session,
      mapped.artifact.id,
      session.artifacts.get(mapped.artifact.id)!,
    );

    return {
      jobId: session.job.id,
      artifactId: mapped.artifact.id,
      reused: mapped.reused,
      width: composition.width,
      height: composition.height,
      markerCount: composition.markers.length,
      relationshipCount: composition.relationships.length,
    };
  },
});
