import { NextResponse } from "next/server";
import { handleCreateGuideJob } from "@/application/commands/create-guide-job";
import { requireActor } from "@/application/services/route-auth";
import { completeGuideRequest, GuideBriefError } from "@/application/services/guide-request-completion";
import { context, jobs, events } from "./runtime";

// Runtime dependencies are centralized in runtime.ts so commands and queries
// share state; adapter selection there is env-based (real adapters when their
// env vars exist, memory fallbacks for local runs and tests).

export type GuideRequestForm = Record<string, FormDataEntryValue>;

function requestPayload(body: { request?: unknown } | GuideRequestForm): unknown {
  if ("request" in body && body.request !== undefined) return body.request;
  return body;
}

export async function POST(request: Request) {
  try {
    const actorId = await requireActor(request);
    const contentType = request.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json")
      ? await request.json() as { request?: unknown; actorId?: unknown; idempotencyKey?: string }
      : Object.fromEntries((await request.formData()).entries()) as { request?: unknown; actorId?: unknown; idempotencyKey?: string };
    if (body.actorId !== undefined) throw new Error("actorId must not be supplied");
    const payload = requestPayload(body);
    // The stored request is always a complete, validated GuideRequest contract
    // keyed by the app job id: parents may send just a destination, but no LLM
    // ever invents contract fields or identifiers downstream.
    const provisionalJobId = `job-${crypto.randomUUID()}`;
    let completed;
    try {
      completed = completeGuideRequest(payload, provisionalJobId);
    } catch (error) {
      if (error instanceof GuideBriefError) return NextResponse.json({ error: "invalid guide brief", issues: error.report.issues }, { status: 400 });
      throw error;
    }
    const result = handleCreateGuideJob({ commandId: provisionalJobId.slice("job-".length), actorId, idempotencyKey: body.idempotencyKey ?? crypto.randomUUID(), payload: completed }, context);
    await jobs.create(result.job);
    if (!result.replayed) await events.publish({ jobId: result.job.id, type: "job.created", job: result.job });
    return NextResponse.json({ job: result.job, replayed: result.replayed }, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid request";
    return NextResponse.json({ error: message }, { status: message === "unauthorized" ? 401 : 400 });
  }
}

