import type { UserAction } from "@/domain/states";
import type { GuideJobRepository } from "@/ports/persistence";
import type { GuidePlanner } from "@/ports/providers";
import type { ArtifactService } from "@/application/services/artifact-service";
import { EventBridge } from "./event-bridge";
import * as steps from "@/pipeline/workflow-steps";
import { RepairService } from "@/application/services/repair-service";

export interface GenerationOrchestrator {
  startGeneration(input: { jobId: string }): Promise<{ sessionId: string; runId: string }>;
  resumeGeneration(input: { jobId: string; action: UserAction }): Promise<void>;
  cancelGeneration(jobId: string): Promise<void>;
}
export type GenerationDependencies = { jobs: GuideJobRepository; artifacts: ArtifactService; events?: EventBridge; planner?: GuidePlanner };
type Run = { sessionId: string; runId: string; waiting: boolean; context: steps.WorkflowStepContext };

/** In-process adapter with the same boundary as the durable eve implementation. */
export class DurableGenerationOrchestrator implements GenerationOrchestrator {
  private readonly runs = new Map<string, Run>();
  constructor(private readonly deps: GenerationDependencies) {}
  async startGeneration({ jobId }: { jobId: string }) {
    const existing = this.runs.get(jobId);
    if (existing) return { sessionId: existing.sessionId, runId: existing.runId };
    const job = await this.deps.jobs.getById(jobId); if (!job) throw new Error(`job not found: ${jobId}`);
    const context: steps.WorkflowStepContext = { job, artifacts: new Map(), artifactService: this.deps.artifacts, dependencyIds: [] };
    const run = { sessionId: `eve-session-${jobId}`, runId: `eve-run-${jobId}`, waiting: true, context };
    this.runs.set(jobId, run);
    // Persist the session binding as job fields (the durable eve adapter does the
    // same), so run identity survives restarts without a module-level run map.
    const bound = await this.deps.jobs.getById(jobId);
    if (bound && !bound.eveSessionId) await this.deps.jobs.update({ ...bound, eveSessionId: run.sessionId, eveRunId: run.runId });
    await this.deps.events?.emit({ jobId, type: "waiting" }, { status: "needs-itinerary-confirmation", phase: "normalizing" });
    return { sessionId: run.sessionId, runId: run.runId };
  }
  async resumeGeneration({ jobId, action }: { jobId: string; action: UserAction }) {
    const run = this.runs.get(jobId); if (!run) throw new Error("generation has not been started");
    if (!run.waiting) return;
    if (action.type !== "approve-itinerary") throw new Error("unsupported user action");
    run.waiting = false;
    const ctx = run.context;
    const latest = await this.deps.jobs.getById(jobId);
    if (!latest) throw new Error(`job not found: ${jobId}`);
    ctx.job = latest;
    // Direct orchestrator callers may begin at draft; walk the same legal path that the route takes before starting generation.
    if (ctx.job.status === "draft") {
      await this.transition(ctx, { type: "normalization.started" });
      await this.transition(ctx, { type: "itinerary.ambiguous" });
      await this.transition(ctx, { type: "itinerary.confirmed" });
    } else if (ctx.job.status === "normalizing" || ctx.job.status === "needs-itinerary-confirmation") {
      await this.transition(ctx, { type: "itinerary.confirmed" });
    }
    const normalized = await this.runStep(ctx, [], steps.normalizeStep); await this.deps.events?.emit({ jobId, type: "step.completed", stepKey: normalized.stepKey }, { status: "normalizing", phase: "normalizing" });
    await this.transition(ctx, { type: "planning.started" });
    const planned = await this.runStep(ctx, [normalized.artifact.id], c => steps.planStep(c, undefined, this.deps.planner));
    await this.transition(ctx, { type: "researching.started" });
    const researched = await this.runStep(ctx, [planned.artifact.id], steps.researchStep);
    await this.transition(ctx, { type: "composition.started" });
    const composed = await this.runStep(ctx, [planned.artifact.id, researched.artifact.id], steps.composeStep);
    await this.transition(ctx, { type: "assets.started" });
    const assets = await this.runStep(ctx, [planned.artifact.id], steps.assetsStep);
    await this.transition(ctx, { type: "map.started" });
    const plan = JSON.parse(new TextDecoder().decode(await ctx.artifactService.readArtifact(planned.artifact))) as import("@/domain/contracts").GuidePlan;

    const mapped = await this.runStep(ctx, [planned.artifact.id, assets.artifact.id], c => steps.mapStep(c, plan));
    await this.transition(ctx, { type: "rendering.started" });
    const rendered = await this.runStep(ctx, [mapped.artifact.id, composed.artifact.id, assets.artifact.id], steps.renderStep);
    await this.transition(ctx, { type: "validation.started" });
    let validated = await this.runStep(ctx, [rendered.artifact.id], steps.validateStep);
    const repair = new RepairService();
    let currentReport = JSON.parse(new TextDecoder().decode(await ctx.artifactService.readArtifact(validated.artifact))) as import("@/domain/contracts").ValidationReport;
    for (;;) {
      if (currentReport.status === "passed") break;
      const repairContext = { attempt: ctx.repairAttempt ?? 0, artifactIds: [...ctx.artifacts.keys()] };
      const contentB = ctx.artifacts.get("content-b");
      const repairPlan = repair.plan(currentReport, contentB ? { ...repairContext, moduleArtifactId: contentB.id } : repairContext);
      if (!repair.canRepair(repairPlan)) throw new Error(repairPlan.action === "validation-exhausted" ? "validation-exhausted" : "validation-unrepairable");
      ctx.repairAttempt = (ctx.repairAttempt ?? 0) + 1;
      if (repairPlan.action === "regenerate-module") await this.runStep(ctx, [planned.artifact.id], steps.composeStep);
      else if (repairPlan.action === "regenerate-asset") await this.runStep(ctx, [planned.artifact.id], steps.assetsStep);
      const repairedRender = await this.runStep(ctx, [mapped.artifact.id, composed.artifact.id, assets.artifact.id], steps.renderStep);
      validated = await this.runStep(ctx, [repairedRender.artifact.id], steps.validateStep);
      currentReport = JSON.parse(new TextDecoder().decode(await ctx.artifactService.readArtifact(validated.artifact))) as import("@/domain/contracts").ValidationReport;
    }
    await this.runStep(ctx, [validated.artifact.id, rendered.artifact.id], steps.publishStep);
    await this.transition(ctx, { type: "job.ready" });
    await this.deps.events?.emit({ jobId, type: "workflow.completed" }, { status: "ready", phase: "ready" });
  }
  async cancelGeneration(jobId: string) { this.runs.delete(jobId); }
  private async transition(ctx: steps.WorkflowStepContext, event: import("@/domain/guide-job").JobEvent) {
    const updated = await this.deps.jobs.transition(ctx.job.id, event, ctx.job.version);
    ctx.job = updated;
    return updated;
  }
  private async runStep(ctx: steps.WorkflowStepContext, dependencyIds: string[], execute: (ctx: steps.WorkflowStepContext) => Promise<steps.StepResult>): Promise<steps.StepResult> {
    ctx.dependencyIds = dependencyIds;
    return execute(ctx);
  }
  private async read(key: string) { const store = (this.deps.artifacts as unknown as { blobStore?: { get(key: string): Promise<Uint8Array> } }).blobStore; if (!store) throw new Error("artifact read unavailable"); return store.get(key); }
}
