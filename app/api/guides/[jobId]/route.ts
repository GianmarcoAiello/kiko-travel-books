import { NextResponse } from "next/server";
import { jobs, events, orchestrator, artifacts, context, commands } from "../runtime";
import { requireActor } from "@/application/services/route-auth";
import { handleCancelGuideJob } from "@/application/commands/cancel-guide-job";
import { handleConfirmItinerary } from "@/application/commands/confirm-itinerary";
import { handleRetryGuideJob } from "@/application/commands/retry-guide-job";
import { DomainTransitionError } from "@/domain/errors";
import type { GuideJob } from "@/domain/guide-job";

type Context = { params: Promise<{ jobId: string }> };
// The approve handler runs the full generation pipeline (LLM planning, research,
// composition, Chromium render) inside the floating resume promise; the default
// 10s serverless timeout would kill it mid-planning with the job parked.
export const maxDuration = 300;
async function owned(request: Request, jobId: string) {
  const actor = await requireActor(request);
  const job = await jobs.getById(jobId);
  if (!job) throw new Error("not found");
  if (job.ownerId !== actor) throw new Error("forbidden");
  // The command context holds bare jobs in memory (the create command's
  // convention); priming it from the repository here keeps confirm/cancel/
  // retry working after a process restart, when the map is empty but the
  // durable job exists.
  context.jobs.set(jobId, job);
  return { actor, job };
}
function commandBody(body: Record<string, unknown>, actor: string, jobId: string, version: number) {
  return { commandId: typeof body.commandId === "string" ? body.commandId : crypto.randomUUID(), actorId: actor, jobId, idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : crypto.randomUUID(), expectedVersion: typeof body.expectedVersion === "number" ? body.expectedVersion : version, payload: {} };
}
function errorResponse(error: unknown, fallback = "transition failed") {
  const message = error instanceof Error ? error.message : fallback;
  return NextResponse.json({ error: message }, { status: message === "unauthorized" ? 401 : message === "forbidden" ? 403 : message === "not found" ? 404 : 409 });
}
/**
 * Workflow view derived from persisted job fields: the orchestrator binds the
 * session on startGeneration (eve does the same), so no module-level run map
 * is needed.
 */
function workflowView(job: GuideJob, state?: string) {
  const workflow: { state: string; sessionId?: string; runId?: string } = { state: state ?? job.status };
  if (job.eveSessionId) {
    workflow.sessionId = job.eveSessionId;
    workflow.runId = job.eveRunId ?? job.eveSessionId;
  }
  return workflow;
}
export async function GET(request: Request, contextRoute: Context) {
  try {
    const { job } = await owned(request, (await contextRoute.params).jobId);
    const jobArtifacts = await artifacts.listForJob(job.id);
    return NextResponse.json({ job, workflow: workflowView(job), artifacts: jobArtifacts });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, contextRoute: Context) {
  try {
    const { jobId } = await contextRoute.params;
    const { actor, job } = await owned(request, jobId);
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    if (body.actorId !== undefined) return NextResponse.json({ error: "actorId must not be supplied" }, { status: 400 });
    const action = body.action;
    if (action === "start-generation") {
      let current = job;
      if (current.status === "draft") current = await jobs.transition(jobId, { type: "normalization.started" }, current.version);
      if (current.status === "normalizing") current = await jobs.transition(jobId, { type: "itinerary.ambiguous" }, current.version);
      const run = await orchestrator.startGeneration({ jobId });
      // Re-sync the command context with the persisted job (transitions above
      // plus the orchestrator's session binding) so later commands validate
      // against the current version.
      const latest = await jobs.getById(jobId);
      if (latest) context.jobs.set(jobId, latest);
      return NextResponse.json({ job: latest ?? current, workflow: { ...run, state: "waiting" } }, { status: 202 });
    }
    if (action === "approve-itinerary") {
      // The itinerary question parks from needs-itinerary-confirmation, where
      // the approve records the confirm command and legally walks to queued —
      // but the research gate (a tool-approval park) lands mid-pipeline (e.g.
      // researching), where itinerary.confirmed is not legal and there is no
      // confirm command to record: the approve just resumes the parked session.
      let updated = job;
      let replayed = false;
      try {
        const result = await handleConfirmItinerary(commandBody(body, actor, jobId, job.version), context, commands);
        if (result.replayed) {
          const replayedJob = (await jobs.getById(jobId)) ?? result.job;
          return NextResponse.json({ job: replayedJob, workflow: workflowView(replayedJob), replayed: true }, { status: 202 });
        }
        updated = await jobs.transition(jobId, { type: "itinerary.confirmed" }, job.version);
        await events.publish({ jobId, type: "itinerary.confirmed", job: updated });
      } catch (error) {
        if (!(error instanceof DomainTransitionError)) throw error;
      }
      const userAction: import("@/domain/states").UserAction = { type: "approve-itinerary" };
      if (typeof body.approvalId === "string") userAction.approvalId = body.approvalId;
      void orchestrator.resumeGeneration({ jobId, action: userAction }).catch(async () => { /* workflow failures are represented by job state */ });
      return NextResponse.json({ job: updated, workflow: workflowView(updated, "running"), replayed }, { status: 202 });
    }
    if (action === "cancel") {
      const result = await handleCancelGuideJob(commandBody(body, actor, jobId, job.version), context, commands);
      if (result.replayed) return NextResponse.json({ job: (await jobs.getById(jobId)) ?? result.job, replayed: true });
      const updated = await jobs.transition(jobId, { type: "job.cancelled" }, job.version);
      await events.publish({ jobId, type: "job.cancelled", job: updated }); return NextResponse.json({ job: updated, replayed: false });
    }
    if (action === "retry") {
      const result = await handleRetryGuideJob(commandBody(body, actor, jobId, job.version), context, commands);
      if (result.replayed) return NextResponse.json({ job: (await jobs.getById(jobId)) ?? result.job, replayed: true });
      const updated = await jobs.transition(jobId, { type: "retry.started" }, job.version);
      await events.publish({ jobId, type: "retry.started", job: updated }); return NextResponse.json({ job: updated, replayed: false });
    }
    return NextResponse.json({ error: "unsupported action" }, { status: 400 });
  } catch (error) { return errorResponse(error); }
}
