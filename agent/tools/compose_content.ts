import { defineTool } from "eve/tools";
import { z } from "zod";
import type { ContentModule, GuidePlan } from "@/domain/contracts";
import { ModelContentComposer } from "@/application/services/content-service";
import type { ResearchResult } from "@/ports/providers";
import {
  artifactService,
  findManifest,
  getGenerationSession,
  loadPayload,
  loadStoredPayloads,
  modelRuntime,
  persistedArtifact,
  rememberManifest,
  stepIdempotencyKey,
} from "../lib/generation-runtime";

export default defineTool({
  description:
    "Compose the Italian child-friendly content modules for a planned guide with the real " +
    "model composer (age 6-8 content-safety validated). Persists the content-modules artifact. " +
    "Requires generate_guide_plan first; research_place results are optional but recommended.",
  inputSchema: z.object({ jobId: z.string().min(1) }),
  outputSchema: z.object({
    jobId: z.string(),
    artifactId: z.string(),
    reused: z.boolean(),
    moduleCount: z.number(),
    researchedPlaces: z.number(),
  }),
  async execute({ jobId }) {
    const session = getGenerationSession(jobId);
    const planManifest = findManifest(session, "guide-plan");
    if (!planManifest) throw new Error(`No guide-plan artifact for job "${jobId}". Call generate_guide_plan first.`);
    const plan = await loadPayload<GuidePlan>(session, planManifest.id, planManifest);

    const research = session.research.length > 0
      ? session.research
      : ((await loadStoredPayloads(jobId, "research-bundle")) as ResearchResult[]);
    const researchArtifactIds = [...session.artifacts.values()]
      .filter((artifact) => artifact.kind === "research-bundle")
      .map((artifact) => artifact.id);

    const modules = await new ModelContentComposer(modelRuntime()).compose({ plan, research: { results: research } });

    const idempotencyKey = stepIdempotencyKey(session, "compose");
    const prior = await persistedArtifact(jobId, idempotencyKey);
    const manifest = prior ?? (await artifactService.writeArtifact(
      {
        ownerId: session.job.ownerId,
        jobId: session.job.id,
        kind: "content-modules",
        idempotencyKey,
        contentType: "application/json",
        dependencyIds: [planManifest.id, ...researchArtifactIds],
        stepKey: "compose",
      },
      new TextEncoder().encode(JSON.stringify(modules)),
    ));
    rememberManifest(session, manifest);

    return {
      jobId: session.job.id,
      artifactId: manifest.id,
      reused: Boolean(prior),
      moduleCount: (modules as ContentModule[]).length,
      researchedPlaces: research.length,
    };
  },
});
