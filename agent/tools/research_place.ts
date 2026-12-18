import { defineTool } from "eve/tools";
import { once } from "eve/tools/approval";
import { z } from "zod";
import { artifactService, getGenerationSession, researchProvider } from "../lib/generation-runtime";

const slug = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default defineTool({
  // Itinerary gate: the first research call of a session pauses for family
  // approval (the runtime emits the tool-approval park; the model cannot skip
  // it). Later calls in the same session auto-allow, so researching the
  // remaining stops needs no further confirmation.
  approval: once(),
  description:
    "Research one place of the trip with real web sources (Exa) plus an Italian child-safe " +
    "summarization pass. Persists one research-bundle artifact per place, idempotent per place. " +
    "Call after generate_guide_plan, once per stop worth researching.",
  inputSchema: z.object({
    jobId: z.string().min(1),
    name: z.string().min(1),
    country: z.string().optional(),
    stopId: z.string().optional(),
  }),
  outputSchema: z.object({
    jobId: z.string(),
    place: z.string(),
    artifactId: z.string(),
    reused: z.boolean(),
    factCount: z.number(),
    sourceCount: z.number(),
    warnings: z.array(z.string()),
  }),
  async execute({ jobId, name, country, stopId }) {
    const session = getGenerationSession(jobId);
    const planManifest = [...session.artifacts.values()].find((artifact) => artifact.kind === "guide-plan");
    const result = await researchProvider().resolvePlace({
      name,
      ...(country !== undefined ? { country } : {}),
      ...(stopId !== undefined ? { stopId } : {}),
    });

    const idempotencyKey = `${session.job.id}:research:${slug(result.place)}:v${session.job.version}:a0`;
    const prior = (await artifactService.listForJob(session.job.id)).find(
      (candidate) => candidate.idempotencyKey === idempotencyKey && candidate.status === "available",
    );
    const manifest = prior ?? (await artifactService.writeArtifact(
      {
        ownerId: session.job.ownerId,
        jobId: session.job.id,
        kind: "research-bundle",
        idempotencyKey,
        contentType: "application/json",
        dependencyIds: planManifest ? [planManifest.id] : [],
        stepKey: "research",
      },
      new TextEncoder().encode(JSON.stringify(result)),
    ));
    if (!prior) session.artifacts.set(manifest.id, manifest);
    if (!session.research.some((entry) => entry.place === result.place)) session.research.push(result);

    return {
      jobId: session.job.id,
      place: result.place,
      artifactId: manifest.id,
      reused: Boolean(prior),
      factCount: result.facts.length,
      sourceCount: result.sources.length,
      warnings: result.warnings,
    };
  },
});
