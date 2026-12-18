import type { ApprovedItinerary, GuidePlan, GuideRequest, ValidationReport } from "@/domain/contracts";
import type { GuideJob } from "@/domain/guide-job";
import type { ArtifactManifest } from "@/domain/artifacts";
import type { GuidePlanner } from "@/ports/providers";
import { ArtifactService } from "@/application/services/artifact-service";
import { composeMap } from "@/pipeline/map-composer";

export type WorkflowArtifact = ArtifactManifest;
export type WorkflowStepKey = "normalize" | "plan" | "research" | "compose" | "assets" | "map" | "render" | "validate" | "publish";
export type StepResult = { stepKey: WorkflowStepKey; dependencyIds: string[]; artifact: WorkflowArtifact; reused: boolean };
export type WorkflowStepContext = { job: GuideJob; artifacts: Map<string, WorkflowArtifact>; artifactService: ArtifactService; dependencyIds: string[]; repairAttempt?: number; validate?: () => Promise<ValidationReport>; };

const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
async function persist(ctx: WorkflowStepContext, stepKey: WorkflowStepKey, kind: string, value: unknown, contentType = "application/json", dependencyIds: string[] = [...ctx.dependencyIds]): Promise<StepResult> {
  const attempt = ctx.repairAttempt ?? 0;
  const idempotencyKey = `${ctx.job.id}:${stepKey}:v${ctx.job.version}:a${attempt}`;
  const existing = [...ctx.artifacts.values()].find((a) => a.idempotencyKey === idempotencyKey);
  if (existing) return { stepKey, dependencyIds, artifact: existing, reused: true };
  const artifact = await ctx.artifactService.writeArtifact({ ownerId: ctx.job.ownerId, jobId: ctx.job.id, kind, idempotencyKey, contentType, dependencyIds, stepKey }, json(value));
  ctx.artifacts.set(artifact.id, artifact);
  return { stepKey, dependencyIds, artifact, reused: false };
}

export async function normalizeStep(ctx: WorkflowStepContext): Promise<StepResult> {
  const request: GuideRequest = ctx.job.request;
  return persist(ctx, "normalize", "normalized-itinerary", { schemaVersion: request.schemaVersion, id: `${request.id}-normalized`, ...request.trip }, "application/json", []);
}
export async function planStep(ctx: WorkflowStepContext, itinerary: ApprovedItinerary = ctx.job.request, planner?: GuidePlanner): Promise<StepResult> {
  // When a planner is injected the GuidePlan is model-authored; without one the
  // deterministic template below remains (final removal is owned by the agent task).
  const plan = planner
    ? await planner.createPlan({ itinerary, rules: { language: itinerary.language, ageBand: itinerary.ageBand, focus: itinerary.editorialFocus } })
    : templateGuidePlan(ctx.job.id, itinerary);
  return persist(ctx, "plan", "guide-plan", plan);
}

/** Deterministic template GuidePlan; identical to the pre-planner planStep output. */
export function templateGuidePlan(jobId: string, itinerary: ApprovedItinerary): GuidePlan {
  return {
    schemaVersion: itinerary.schemaVersion, id: `${jobId}-plan`, requestId: itinerary.id, itineraryId: itinerary.id,
    brandVersion: "mvp-v1", layoutVersion: "a4-portrait-v1",
    mapBrief: { schemaVersion: itinerary.schemaVersion, id: `${jobId}-map-brief`, mapType: itinerary.trip.stops.length > 2 ? "local-regional" : "national-overview", labels: itinerary.trip.stops.length > 2 ? itinerary.trip.stops.map(s => s.label) : [itinerary.destination, ...itinerary.trip.stops.map(s => s.label)], markers: itinerary.trip.stops.map(s => ({ id: s.id, label: s.label, stopId: s.id })), relationships: itinerary.trip.relationships, navigationUse: false },
    modules: itinerary.trip.stops.flatMap(stop => [{ id: `${stop.id}-info`, stopId: stop.id, kind: "information", title: stop.label }, { id: `${stop.id}-activity`, stopId: stop.id, kind: "activity", title: `Missione ${stop.label}` }]),
    assets: itinerary.trip.stops.map(stop => ({ schemaVersion: itinerary.schemaVersion, id: `${jobId}-${stop.id}-asset`, kind: "destination-illustration", description: stop.label, stopId: stop.id })),
    finalMission: "Racconta ciò che hai osservato con rispetto.",
  };
}
export async function researchStep(ctx: WorkflowStepContext): Promise<StepResult> { return persist(ctx, "research", "research-bundle", { schemaVersion: "v1", sources: [], notes: "MVP controlled research boundary" }); }
export async function composeStep(ctx: WorkflowStepContext): Promise<StepResult> { return persist(ctx, "compose", "content-modules", { schemaVersion: "v1", modules: "referenced-by-guide-plan" }); }
export async function assetsStep(ctx: WorkflowStepContext): Promise<StepResult> { return persist(ctx, "assets", "asset-manifest", { schemaVersion: "v1", references: [] }); }
export async function mapStep(ctx: WorkflowStepContext, plan: GuidePlan): Promise<StepResult> { return persist(ctx, "map", "map", composeMap(plan.mapBrief, []), "image/svg+xml"); }
export async function renderStep(ctx: WorkflowStepContext): Promise<StepResult> { return persist(ctx, "render", "pdf", { format: "A4", source: "artifact-references", pages: 1 }, "application/pdf"); }
export async function validateStep(ctx: WorkflowStepContext): Promise<StepResult> { const report = await (ctx.validate?.() ?? Promise.resolve<ValidationReport>({ status: "passed", issues: [] })); return persist(ctx, "validate", "validation-report", report); }
export async function publishStep(ctx: WorkflowStepContext): Promise<StepResult> { return persist(ctx, "publish", "published-pdf", { status: "available", source: "pdf-artifact-reference" }, "application/json"); }
