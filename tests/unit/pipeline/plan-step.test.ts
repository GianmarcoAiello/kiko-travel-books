import { describe, expect, it } from "vitest";
import { planStep, type StepResult, type WorkflowStepContext } from "@/pipeline/workflow-steps";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { ArtifactService } from "@/application/services/artifact-service";
import type { GuidePlanner } from "@/ports/providers";
import type { GuideJob } from "@/domain/guide-job";
import type { GuidePlan, GuideRequest } from "@/domain/contracts";
import japanAJson from "@/../fixtures/japan/japan-a-first-explorer.v1.json";

const request = japanAJson as GuideRequest;

function stepContext(jobId: string): WorkflowStepContext {
  const job: GuideJob = { id: jobId, ownerId: "owner-1", request, status: "planning", phase: "planning", version: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  return { job, artifacts: new Map(), artifactService: new ArtifactService(new MemoryArtifactCatalog(), new MemoryBlobStore(), { environment: "test" }), dependencyIds: [] };
}

async function persistedPlan(ctx: WorkflowStepContext, step: StepResult): Promise<GuidePlan> {
  return JSON.parse(new TextDecoder().decode(await ctx.artifactService.readArtifact(step.artifact))) as GuidePlan;
}

describe("planStep planner injection", () => {
  it("keeps the deterministic template plan when no planner is injected", async () => {
    const ctx = stepContext("job-template");
    const result = await planStep(ctx);
    const plan = await persistedPlan(ctx, result);
    expect(result.reused).toBe(false);
    expect(plan.id).toBe("job-template-plan");
    expect(plan.brandVersion).toBe("mvp-v1");
    expect(plan.layoutVersion).toBe("a4-portrait-v1");
    expect(plan.itineraryId).toBe(request.id);
  });

  it("uses an injected planner and derives editorial rules from the itinerary", async () => {
    const ctx = stepContext("job-planner");
    const plannerPlan: GuidePlan = { schemaVersion: "v1", id: "planner-plan", requestId: request.id, itineraryId: request.id, mapBrief: { schemaVersion: "v1", id: "planner-map", mapType: "national-overview", labels: ["Japan"], markers: [], relationships: request.trip.relationships, navigationUse: false }, modules: [], assets: [], finalMission: "planner-authored" };
    const calls: Array<{ itinerary: unknown; rules: unknown }> = [];
    const planner: GuidePlanner = {
      async createPlan(input) {
        calls.push({ itinerary: input.itinerary, rules: input.rules });
        return plannerPlan;
      },
    };
    const result = await planStep(ctx, undefined, planner);
    const plan = await persistedPlan(ctx, result);
    expect(plan).toEqual(plannerPlan);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.itinerary).toBe(ctx.job.request);
    expect(calls[0]!.rules).toEqual({ language: "it", ageBand: "6-8", focus: request.editorialFocus });
  });
});
