import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { verifyTokenMock } = vi.hoisted(() => ({ verifyTokenMock: vi.fn() }));

// This suite exercises the memory composition (placeholder auth, no durable
// store). Blank DATABASE_URL before the runtime module is imported so a local
// `.env.local` with real Neon credentials cannot flip the composition root and
// leak durable state between runs (e.g. command_results replays).
vi.hoisted(() => { process.env.DATABASE_URL = ""; });

// The Clerk SDK boundary is mocked: routes run for real, token verification does not.
vi.mock("@clerk/backend", () => ({ verifyToken: verifyTokenMock }));

import { POST as create } from "../../../app/api/guides/route";
import { GET as getJob, POST as postJob } from "../../../app/api/guides/[jobId]/route";
import { GET as getEvents } from "../../../app/api/guides/[jobId]/events/route";

const CLERK_SECRET = "sk_test_job_routes";

beforeEach(() => { verifyTokenMock.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("job routes with placeholder auth (no Clerk keys)", () => {
  beforeEach(() => { vi.stubEnv("CLERK_SECRET_KEY", ""); });

  it("accepts form submissions and enforces ownership", async () => {
    const response = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-actor-id": "alice" }, body: "destination=Japan" }));
    expect(response.status).toBe(201);
    const { job } = await response.json();
    expect((await getJob(new Request("http://localhost"), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(401);
    expect((await getJob(new Request("http://localhost", { headers: { "x-actor-id": "bob" } }), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(403);
    expect((await getJob(new Request("http://localhost", { headers: { "x-actor-id": "alice" } }), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(200);
    expect((await getEvents(new Request("http://localhost", { headers: { "x-actor-id": "alice" } }), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(200);
  });

  // The routes run against the composed runtime: start-generation persists the
  // workflow session on the job (no module-level run map), and approve replays
  // come from the CommandStore, so a repeated key never re-applies the transition.
  it("runs start-generation, persists the workflow on the job, and replays approvals", async () => {
    const created = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/json", "x-actor-id": "alice" }, body: JSON.stringify({ destination: "Japan" }) }));
    expect(created.status).toBe(201);
    const { job } = await created.json();
    const post = (body: Record<string, unknown>) => postJob(new Request(`http://localhost/api/guides/${job.id}`, { method: "POST", headers: { "content-type": "application/json", "x-actor-id": "alice" }, body: JSON.stringify(body) }), { params: Promise.resolve({ jobId: job.id }) });
    const started = await post({ action: "start-generation" });
    expect(started.status).toBe(202);
    const startBody = await started.json();
    expect(startBody.workflow.state).toBe("waiting");
    expect(startBody.workflow.sessionId).toBeTruthy();
    expect(startBody.workflow.runId).toBeTruthy();

    const view = await getJob(new Request("http://localhost", { headers: { "x-actor-id": "alice" } }), { params: Promise.resolve({ jobId: job.id }) });
    expect(view.status).toBe(200);
    const viewBody = await view.json();
    expect(viewBody.job.status).toBe("needs-itinerary-confirmation");
    expect(viewBody.workflow.sessionId).toBe(startBody.workflow.sessionId);
    expect(viewBody.workflow.runId).toBe(startBody.workflow.runId);
    expect(viewBody.workflow.state).toBe("needs-itinerary-confirmation");

    const approve = { action: "approve-itinerary", idempotencyKey: "approve-once" };
    const first = await post(approve);
    expect(first.status).toBe(202);
    const firstBody = await first.json();
    expect(firstBody.replayed).toBe(false);
    expect(firstBody.workflow.state).toBe("running");
    expect(firstBody.workflow.sessionId).toBe(startBody.workflow.sessionId);

    // The floating resume pipeline keeps transitioning the job after the 202
    // (all the way to ready in the memory composition); let it settle so the
    // replay's fresh read has a stable version to compare against.
    let settled = firstBody.job;
    for (let i = 0; i < 200; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      const next = await (await getJob(new Request("http://localhost", { headers: { "x-actor-id": "alice" } }), { params: Promise.resolve({ jobId: job.id }) })).json();
      if (next.job.version === settled.version) break;
      settled = next.job;
    }

    const second = await post(approve);
    expect(second.status).toBe(202);
    const secondBody = await second.json();
    expect(secondBody.replayed).toBe(true);
    expect(secondBody.job.id).toBe(job.id);
    // The replay short-circuits in the store and performs no transition, so the
    // settled version is unchanged: a double-apply regression would bump it.
    expect(secondBody.job.version).toBe(settled.version);
  });
});

describe("job routes with Clerk configured", () => {
  beforeEach(() => { vi.stubEnv("CLERK_SECRET_KEY", CLERK_SECRET); });

  it("authenticates a verified Clerk session end-to-end", async () => {
    verifyTokenMock.mockResolvedValue({ sub: "user_clerk" });
    const response = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Bearer session-jwt" }, body: "destination=Japan" }));
    expect(response.status).toBe(201);
    const { job } = await response.json();
    expect(job.ownerId).toBe("user_clerk");
    expect((await getJob(new Request("http://localhost", { headers: { authorization: "Bearer session-jwt" } }), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(200);
    expect((await getEvents(new Request("http://localhost", { headers: { authorization: "Bearer session-jwt" } }), { params: Promise.resolve({ jobId: job.id }) })).status).toBe(200);
  });

  it("authenticates a verified __session cookie", async () => {
    verifyTokenMock.mockResolvedValue({ sub: "user_cookie" });
    const response = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", cookie: "__session=session-jwt" }, body: "destination=Japan" }));
    expect(response.status).toBe(201);
    const { job } = await response.json();
    expect(job.ownerId).toBe("user_cookie");
  });

  it("never trusts the placeholder header while Clerk is configured (no silent fake-auth)", async () => {
    const response = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-actor-id": "alice" }, body: "destination=Japan" }));
    expect(response.status).toBe(401);
    expect(verifyTokenMock).not.toHaveBeenCalled();
  });

  it("rejects a session token that fails verification", async () => {
    verifyTokenMock.mockRejectedValue(new Error("expired"));
    const response = await create(new Request("http://localhost/api/guides", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Bearer session-jwt" }, body: "destination=Japan" }));
    expect(response.status).toBe(401);
  });
});
