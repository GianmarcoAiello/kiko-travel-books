import { NextResponse } from "next/server";
import { events, jobs } from "../../runtime";
import { requireActor } from "@/application/services/route-auth";

type Context = { params: Promise<{ jobId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await requireActor(request); const { jobId } = await context.params; const job = await jobs.getById(jobId);
    if (!job) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (job.ownerId !== actor) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
    return NextResponse.json({ events: await events.replay(jobId, Number.isFinite(after) ? after : 0) });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "error" }, { status: 401 }); }
}
