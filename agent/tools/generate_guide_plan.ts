import { defineTool } from "eve/tools";
import { z } from "zod";
import { normalizeStep, planStep } from "@/pipeline/workflow-steps";
import type { GuidePlan, GuideRequest } from "@/domain/contracts";
import { createGenerationSession, loadPayload, ownerFromSessionAuth, stepContext } from "../lib/generation-runtime";

const tripStopShape = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.string(),
  day: z.number().int().positive(),
  parentPlace: z.string().optional(),
});

const requestShape = z.object({
  schemaVersion: z.literal("v1"),
  id: z.string().min(1),
  collection: z.literal("kiko-travel-books"),
  destination: z.string().min(1),
  language: z.literal("it"),
  ageBand: z.literal("6-8"),
  format: z.literal("A4"),
  activityProfile: z.literal("standard"),
  tripDuration: z.number().int().positive(),
  trip: z.object({
    days: z.number().int().positive(),
    stops: z.array(tripStopShape).min(1),
    relationships: z.array(z.object({ from: z.string(), to: z.string(), kind: z.string() })),
  }),
  editorialFocus: z.array(z.string()),
});

export default defineTool({
  description:
    "Normalize a Kiko Travel Books guide brief and derive the deterministic GuidePlan " +
    "(map brief, module scaffold, asset requirements). Persists the normalized-itinerary " +
    "and guide-plan artifacts idempotently. Call this first, before any other generation tool. " +
    "Pass jobId and ownerId exactly as provided in the generation brief metadata.",
  inputSchema: z.object({
    request: requestShape,
    jobId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    ownerId: z.string().min(1).optional(),
  }),
  outputSchema: z.object({
    jobId: z.string(),
    ownerId: z.string(),
    itineraryArtifactId: z.string(),
    itineraryReused: z.boolean(),
    planArtifactId: z.string(),
    planId: z.string(),
    mapType: z.enum(["national-overview", "local-regional"]),
    moduleCount: z.number(),
    assetCount: z.number(),
  }),
  async execute({ request, jobId, ownerId }, ctx) {
    // The orchestrator-supplied app binding wins: artifacts must land under the
    // job the application tracks, never under an LLM-invented identifier.
    const session = createGenerationSession(request as GuideRequest, ownerId ?? ownerFromSessionAuth(ctx.session), jobId);
    const normalized = await normalizeStep(stepContext(session, []));
    const planned = await planStep(stepContext(session, [normalized.artifact.id]));
    const plan = await loadPayload<GuidePlan>(session, planned.artifact.id, session.artifacts.get(planned.artifact.id)!);
    return {
      jobId: session.job.id,
      ownerId: session.job.ownerId,
      itineraryArtifactId: normalized.artifact.id,
      itineraryReused: normalized.reused,
      planArtifactId: planned.artifact.id,
      planId: plan.id,
      mapType: plan.mapBrief.mapType,
      moduleCount: plan.modules.length,
      assetCount: plan.assets.length,
    };
  },
});
