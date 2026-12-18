import { Client } from "eve/client";
import type { InputResponse, MessageStreamEvent } from "eve/client";
import { describe, expect, test } from "vitest";
import { EventBridge, type PublicGuideEvent } from "@/adapters/eve/event-bridge";
import { EveGenerationOrchestrator, type EveClient, type EveSessionHandle, type EveSessionsApi } from "@/adapters/eve/eve-generation-orchestrator";
import { MemoryJobRepository } from "@/adapters/memory/memory-job-repository";
import japanAJson from "@/../fixtures/japan/japan-a-first-explorer.v1.json";
import type { GuideRequest } from "@/domain/contracts";
import type { GuideJob } from "@/domain/guide-job";
import type { UserAction } from "@/domain/states";

const japanA = japanAJson as GuideRequest;

/**
 * EveGenerationOrchestrator contract (Task 7).
 *
 * Two layers live here on purpose:
 *  - the tokenless suite below drives a mocked eve client and always runs:
 *    it pins the port behavior (session creation, eve-field persistence,
 *    stream translation through EventBridge, pause/resume/cancel semantics);
 *  - the suite at the bottom is gated on EVE_BASE_URL and replays the same
 *    flow against a live `eve dev` server booted by `next dev` (the withEve
 *    mount), whose mockModel agent needs no provider keys.
 */

const describeLive = process.env.EVE_BASE_URL ? describe : describe.skip;

function makeJob(id: string, request: GuideRequest): GuideJob {
  const now = new Date().toISOString();
  return { id, ownerId: "owner-a", request, status: "draft", phase: "draft", version: 0, createdAt: now, updatedAt: now };
}

let eventCounter = 0;
function eveEvent(type: string, data: Record<string, unknown>): MessageStreamEvent {
  eventCounter += 1;
  return { type, data, meta: { id: `evt-${String(eventCounter).padStart(4, "0")}`, at: new Date().toISOString() } } as unknown as MessageStreamEvent;
}

const itineraryQuestion = {
  requestId: "req-1",
  kind: "question" as const,
  prompt: "Approvi l'itinerario prima che generi contenuti, illustrazioni e PDF?",
  action: { callId: "call-ask", kind: "tool-call" as const, toolName: "ask_question", input: {} },
  options: [
    { id: "approve", label: "Approva l'itinerario" },
    { id: "revise", label: "Chiedi modifiche" },
  ],
  allowFreeform: false,
};

/** Mirrors the runtime's tool-approval request for the gated research_place itinerary gate. */
const researchApproval = {
  requestId: "req-approval-1",
  kind: "tool-approval" as const,
  prompt: "Approve tool call: research_place",
  action: { callId: "call-research", kind: "tool-call" as const, toolName: "research_place", input: {} },
  options: [
    { id: "approve", label: "Approve" },
    { id: "cancel", label: "Cancel" },
  ],
  allowFreeform: false,
  display: "confirmation" as const,
};

/** Turn 1: the agent plans then durably parks on the itinerary question. */
const PAUSE_TURN: MessageStreamEvent[] = [
  eveEvent("session.started", {}),
  eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
  eveEvent("actions.requested", { actions: [{ callId: "call-plan", kind: "tool-call", toolName: "generate_guide_plan", input: {} }], stepIndex: 0, sequence: 1, turnId: "turn-1" }),
  eveEvent("action.result", { result: { callId: "call-plan", kind: "tool-result", toolName: "generate_guide_plan", output: {} }, status: "completed", stepIndex: 0, sequence: 2, turnId: "turn-1" }),
  eveEvent("input.requested", { requests: [itineraryQuestion], stepIndex: 1, sequence: 3, turnId: "turn-1" }),
  eveEvent("turn.completed", { turnId: "turn-1", sequence: 4 }),
  eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
];

/** Turn 2: the answered question resumes the agent, which composes the map and idles. */
const MAP_TURN: MessageStreamEvent[] = [
  eveEvent("turn.started", { turnId: "turn-2", sequence: 5 }),
  eveEvent("input.resolved", { resolutions: [{ requestId: "req-1", kind: "question", outcome: "answered" }], stepIndex: 0, sequence: 6, turnId: "turn-2" }),
  eveEvent("actions.requested", { actions: [{ callId: "call-map", kind: "tool-call", toolName: "compose_map", input: {} }], stepIndex: 0, sequence: 7, turnId: "turn-2" }),
  eveEvent("action.result", { result: { callId: "call-map", kind: "tool-result", toolName: "compose_map", output: {} }, status: "completed", stepIndex: 0, sequence: 8, turnId: "turn-2" }),
  eveEvent("message.completed", { finishReason: "stop", message: "Itinerario approvato. Prossimi passi: research_place.", stepIndex: 1, sequence: 9, turnId: "turn-2" }),
  eveEvent("turn.completed", { turnId: "turn-2", sequence: 10 }),
  eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
];

class ScriptedEveSession implements EveSessionHandle {
  readonly responses: InputResponse[][] = [];
  readonly sentMessages: string[] = [];
  cancelRequests = 0;
  private readonly batches: MessageStreamEvent[][];
  private readonly revealed: MessageStreamEvent[] = [];
  private revealedBatches = 0;

  constructor(readonly sessionId: string, batches: MessageStreamEvent[][]) {
    this.batches = [...batches];
  }

  /** The durable cursor derives from what has been revealed so far (0 before the first read). */
  get state(): { sessionId: string; streamIndex: number } {
    return { sessionId: this.sessionId, streamIndex: this.revealed.length };
  }

  async send(message: string): Promise<{ sessionId: string }> {
    this.sentMessages.push(message);
    // A real model always answers a nudge with a turn; a script that runs out
    // of batches therefore yields an empty boundary-only turn, which the
    // orchestrator treats as another stall.
    if (this.batches.length === 0) {
      const turnId = `turn-nudge-${this.sentMessages.length}`;
      this.batches.push([
        eveEvent("turn.started", { turnId, sequence: this.revealed.length }),
        eveEvent("turn.completed", { turnId, sequence: this.revealed.length + 1 }),
        eveEvent("session.waiting", { continuationToken: this.sessionId, wait: "next-user-message" }),
      ]);
    }
    return { sessionId: this.sessionId };
  }

  async respond(inputResponses: readonly InputResponse[]): Promise<{ sessionId: string }> {
    this.responses.push([...inputResponses]);
    return { sessionId: this.sessionId };
  }

  async cancel(): Promise<{ sessionId: string; status: "accepted" }> {
    this.cancelRequests += 1;
    return { sessionId: this.sessionId, status: "accepted" };
  }

  /**
   * Mirrors the real snapshot contract: a finite read returns the durable
   * prefix from index 0 through the current tail. The first scripted turn is
   * available immediately; each later turn only exists once a response (resume)
   * or a sent message (nudge) was recorded, so reattach probes never consume
   * the next turn's events and repeated polls never reveal them prematurely.
   */
  async snapshot(): Promise<{ events: readonly MessageStreamEvent[]; session: { sessionId: string; streamIndex: number } }> {
    if (this.responses.length + this.sentMessages.length + 1 > this.revealedBatches && this.batches.length > 0) {
      this.revealed.push(...this.batches.shift()!);
      this.revealedBatches += 1;
    }
    const streamIndex = this.revealed.length;
    return { events: [...this.revealed], session: { sessionId: this.sessionId, streamIndex } };
  }
}

class ScriptedEveClient implements EveClient {
  readonly sessions: EveSessionsApi;
  readonly createInputs: { message: string }[] = [];
  private readonly sessionsById = new Map<string, ScriptedEveSession>();

  constructor(scripts: Record<string, MessageStreamEvent[][]>) {
    this.sessions = {
      create: async (input: { message: string }) => {
        this.createInputs.push(input);
        const sessionId = `wrun-${this.createInputs.length}`;
        const session = new ScriptedEveSession(sessionId, scripts[sessionId] ?? []);
        this.sessionsById.set(sessionId, session);
        return { response: { sessionId }, session };
      },
      attach: (sessionId: string) => {
        const session = this.sessionsById.get(sessionId);
        if (!session) throw new Error(`unknown scripted session: ${sessionId}`);
        return session;
      },
    };
  }

  session(sessionId: string): ScriptedEveSession | undefined {
    return this.sessionsById.get(sessionId);
  }
}

interface Harness {
  jobs: MemoryJobRepository;
  events: PublicGuideEvent[];
  client: ScriptedEveClient;
  orchestrator: EveGenerationOrchestrator;
}

function harness(scripts: Record<string, MessageStreamEvent[][]>): Harness {
  const jobs = new MemoryJobRepository();
  const events: PublicGuideEvent[] = [];
  const bridge = new EventBridge({ publish: async event => { events.push(event); return event; } });
  const client = new ScriptedEveClient(scripts);
  const orchestrator = new EveGenerationOrchestrator({ jobs, events: bridge, client });
  return { jobs, events, client, orchestrator };
}

/** Mirrors what the route does before startGeneration: draft -> normalizing -> needs-itinerary-confirmation. */
async function prewalkToItineraryGate(jobs: MemoryJobRepository, job: GuideJob): Promise<void> {
  let current = await jobs.transition(job.id, { type: "normalization.started" }, job.version);
  current = await jobs.transition(job.id, { type: "itinerary.ambiguous" }, current.version);
}

/** Turn 3: a nudge turn that finishes the pipeline through publish_guide, walking the job to ready. */
const PUBLISH_TURN: MessageStreamEvent[] = [
  eveEvent("turn.started", { turnId: "turn-3", sequence: 11 }),
  eveEvent("actions.requested", { actions: [{ callId: "call-publish", kind: "tool-call", toolName: "publish_guide", input: {} }], stepIndex: 0, sequence: 12, turnId: "turn-3" }),
  eveEvent("action.result", { result: { callId: "call-publish", kind: "tool-result", toolName: "publish_guide", output: {} }, status: "completed", stepIndex: 0, sequence: 13, turnId: "turn-3" }),
  eveEvent("turn.completed", { turnId: "turn-3", sequence: 14 }),
  eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
];

const approve: UserAction = { type: "approve-itinerary" };

describe("EveGenerationOrchestrator (mocked eve client, tokenless)", () => {
  test("startGeneration creates a session, persists the eve fields, and parks the job on the itinerary question", async () => {
    const { jobs, client, orchestrator } = harness({ "wrun-1": [PAUSE_TURN, MAP_TURN] });
    const job = makeJob("job-park", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);

    const run = await orchestrator.startGeneration({ jobId: job.id });

    expect(run).toEqual({ sessionId: "wrun-1", runId: "turn-1" });
    expect(client.createInputs).toHaveLength(1);
    expect(client.createInputs[0]?.message).toContain(JSON.stringify(japanA));
    expect(client.createInputs[0]?.message).toContain("generate_guide_plan");
    const stored = await jobs.getById(job.id);
    expect(stored).toMatchObject({
      eveSessionId: "wrun-1",
      eveRunId: "turn-1",
      pendingInputRequestId: "req-1",
      status: "needs-itinerary-confirmation",
    });
  });

  test("startGeneration walks a draft job to needs-itinerary-confirmation when the agent parks", async () => {
    const { jobs, orchestrator, events } = harness({ "wrun-1": [[
      eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
      eveEvent("input.requested", { requests: [itineraryQuestion], stepIndex: 0, sequence: 1, turnId: "turn-1" }),
      eveEvent("turn.completed", { turnId: "turn-1", sequence: 2 }),
      eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
    ]] });
    const job = makeJob("job-draft-pause", japanA);
    await jobs.create(job);

    await orchestrator.startGeneration({ jobId: job.id });

    const stored = await jobs.getById(job.id);
    expect(stored).toMatchObject({ status: "needs-itinerary-confirmation", pendingInputRequestId: "req-1" });
    expect(events.map(event => event.type)).toEqual(["waiting"]);
    expect(events[0]).toMatchObject({ sequence: 1, requiresAction: true, publicStatus: "needs-itinerary-confirmation", phase: "needs-itinerary-confirmation" });
  });

  test("a turn that stalls after planning gets nudged back onto the gated pipeline and parks", async () => {
    const stalledTurn: MessageStreamEvent[] = [
      eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
      eveEvent("turn.completed", { turnId: "turn-1", sequence: 1 }),
      eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
    ];
    const { jobs, client, orchestrator, events } = harness({ "wrun-1": [stalledTurn, PAUSE_TURN] });
    const job = makeJob("job-stall-nudge", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);

    await orchestrator.startGeneration({ jobId: job.id });

    expect(client.session("wrun-1")?.sentMessages).toHaveLength(1);
    expect(await jobs.getById(job.id)).toMatchObject({ status: "needs-itinerary-confirmation", pendingInputRequestId: "req-1" });
    expect(events.map(event => event.type)).toContain("waiting");
  });

  test("an agent that stalls past the nudge budget fails the job with AGENT_STALLED", async () => {
    const stalledTurn: MessageStreamEvent[] = [
      eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
      eveEvent("turn.completed", { turnId: "turn-1", sequence: 1 }),
      eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
    ];
    const { jobs, client, orchestrator, events } = harness({ "wrun-1": [stalledTurn, stalledTurn, stalledTurn, stalledTurn, stalledTurn] });
    const job = makeJob("job-stall-fail", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);

    await orchestrator.startGeneration({ jobId: job.id });

    expect(client.session("wrun-1")?.sentMessages).toHaveLength(4);
    expect(await jobs.getById(job.id)).toMatchObject({ status: "failed" });
    expect(events.at(-1)).toMatchObject({ type: "workflow.failed", payload: { errorCode: "AGENT_STALLED" } });
  });

  test("an approval-gated research call parks the job like an ask_question and resumes on approve", async () => {
    const { jobs, client, orchestrator, events } = harness({ "wrun-1": [[
      eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
      eveEvent("input.requested", { requests: [researchApproval], stepIndex: 0, sequence: 1, turnId: "turn-1" }),
      eveEvent("turn.completed", { turnId: "turn-1", sequence: 2 }),
      eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
    ], MAP_TURN, PUBLISH_TURN] });
    const job = makeJob("job-approval-pause", japanA);
    await jobs.create(job);

    await orchestrator.startGeneration({ jobId: job.id });

    const parked = await jobs.getById(job.id);
    expect(parked).toMatchObject({ status: "needs-itinerary-confirmation", pendingInputRequestId: "req-approval-1" });
    expect(events.map(event => event.type)).toContain("waiting");

    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });

    expect(client.session("wrun-1")?.responses).toEqual([[{ requestId: "req-approval-1", optionId: "approve" }]]);
    const resumed = await jobs.getById(job.id);
    expect(resumed).toMatchObject({ status: "ready" });
    expect(resumed?.pendingInputRequestId).toBeUndefined();
  });

  test("stream events translate into sequenced public GuideEvents across start, resume, and nudge continuation", async () => {
    const { jobs, orchestrator, events } = harness({ "wrun-1": [PAUSE_TURN, MAP_TURN, PUBLISH_TURN] });
    const job = makeJob("job-translate", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);

    await orchestrator.startGeneration({ jobId: job.id });
    expect(events.map(event => [event.sequence, event.type, (event.payload as { stepKey?: string } | undefined)?.stepKey])).toEqual([
      [1, "step.started", "plan"],
      [2, "step.completed", "plan"],
      [3, "waiting", undefined],
    ]);
    expect(events[2]).toMatchObject({ requiresAction: true, publicStatus: "needs-itinerary-confirmation" });

    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });

    expect(events.map(event => [event.sequence, event.type, (event.payload as { stepKey?: string } | undefined)?.stepKey])).toEqual([
      [1, "step.started", "plan"],
      [2, "step.completed", "plan"],
      [3, "waiting", undefined],
      [4, "step.started", "map"],
      [5, "step.completed", "map"],
      [6, "step.started", "publish"],
      [7, "step.completed", "publish"],
      [8, "workflow.completed", undefined],
    ]);
    // The scripted agent idles after compose_map; the stall nudge pushes it
    // through publish_guide, walking the job all the way to ready.
    const stored = await jobs.getById(job.id);
    expect(stored).toMatchObject({ status: "ready", phase: "ready" });
    expect(stored?.pendingInputRequestId).toBeUndefined();
  });

  test("resumeGeneration answers the stored pending request through session.respond and walks the confirmed itinerary", async () => {
    const { jobs, client, orchestrator } = harness({ "wrun-1": [PAUSE_TURN, MAP_TURN, PUBLISH_TURN] });
    const job = makeJob("job-resume", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);
    await orchestrator.startGeneration({ jobId: job.id });

    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });

    const session = client.session("wrun-1");
    // The parked request is a question (ask_question), so the resume answers freeform.
    expect(session?.responses).toEqual([[expect.objectContaining({ requestId: "req-1", text: expect.stringContaining("itinerario") })]]);
    expect(await jobs.getById(job.id)).toMatchObject({ status: "ready" });
  });

  test("resumeGeneration is a no-op without a pending request, and rejects unsupported actions or unstarted jobs", async () => {
    const { jobs, client, orchestrator } = harness({ "wrun-1": [PAUSE_TURN, MAP_TURN, PUBLISH_TURN] });
    const unstarted = makeJob("job-unstarted", japanA);
    await jobs.create(unstarted);
    await expect(orchestrator.resumeGeneration({ jobId: unstarted.id, action: approve })).rejects.toThrow(/generation has not been started/);

    const job = makeJob("job-guards", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);
    await orchestrator.startGeneration({ jobId: job.id });
    await expect(orchestrator.resumeGeneration({ jobId: job.id, action: { type: "revise-itinerary" } as unknown as UserAction })).rejects.toThrow(/unsupported user action/);
    expect(client.session("wrun-1")?.responses).toHaveLength(0);

    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });
    const responses = client.session("wrun-1")?.responses.length ?? 0;
    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });
    // The pending request was cleared on the first resume, so the repeat is a no-op.
    expect(client.session("wrun-1")?.responses.length).toBe(responses);
  });

  test("startGeneration reuses the persisted session binding instead of creating a second session", async () => {
    const { jobs, client, orchestrator } = harness({});
    const now = new Date().toISOString();
    await jobs.create({ ...makeJob("job-bound", japanA), status: "normalizing", phase: "normalizing", version: 1, eveSessionId: "wrun-bound", eveRunId: "turn-9", updatedAt: now });

    const run = await orchestrator.startGeneration({ jobId: "job-bound" });

    expect(run).toEqual({ sessionId: "wrun-bound", runId: "turn-9" });
    expect(client.createInputs).toHaveLength(0);
  });

  test("cancelGeneration cancels the active turn and transitions the job to cancelled", async () => {
    const { jobs, client, orchestrator } = harness({ "wrun-1": [PAUSE_TURN] });
    const job = makeJob("job-cancel", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);
    await orchestrator.startGeneration({ jobId: job.id });

    await orchestrator.cancelGeneration(job.id);

    expect(client.session("wrun-1")?.cancelRequests).toBe(1);
    expect(await jobs.getById(job.id)).toMatchObject({ status: "cancelled" });
  });

  test("a failed turn transitions the job to failed and publishes the failure with its error code", async () => {
    const { jobs, orchestrator, events } = harness({ "wrun-1": [[
      eveEvent("turn.started", { turnId: "turn-1", sequence: 0 }),
      // The plan call moves the job onto the canonical chain (queued -> planning),
      // from where a turn failure is an expressible domain outcome.
      eveEvent("actions.requested", { actions: [{ callId: "call-plan", kind: "tool-call", toolName: "generate_guide_plan", input: {} }], stepIndex: 0, sequence: 1, turnId: "turn-1" }),
      eveEvent("turn.failed", { code: "MODEL_CALL_FAILED", message: "gateway rejected the call", sequence: 2, turnId: "turn-1" }),
      eveEvent("session.waiting", { continuationToken: "wrun-1", wait: "next-user-message" }),
    ]] });
    const job = makeJob("job-failed", japanA);
    await jobs.create(job);
    await prewalkToItineraryGate(jobs, job);
    await jobs.transition(job.id, { type: "itinerary.confirmed" }, 2);

    await orchestrator.startGeneration({ jobId: job.id });

    expect(await jobs.getById(job.id)).toMatchObject({ status: "failed", phase: "planning" });
    expect(events.at(-1)).toMatchObject({ type: "workflow.failed", publicStatus: "failed", payload: { errorCode: "MODEL_CALL_FAILED" } });
  });
});

describeLive("EveGenerationOrchestrator (live eve dev server)", () => {
  const host = process.env.EVE_BASE_URL as string;

  test("parks on the itinerary question and resumes after approval over real HTTP+NDJSON", async () => {
    const jobs = new MemoryJobRepository();
    const events: PublicGuideEvent[] = [];
    const bridge = new EventBridge({ publish: async event => { events.push(event); return event; } });
    const request: GuideRequest = { ...japanA, id: `japan-a-eve-orchestrator-${Date.now()}` };
    const job = makeJob(`job-${request.id}`, request);
    await jobs.create(job);
    const orchestrator = new EveGenerationOrchestrator({ jobs, events: bridge, client: new Client({ host }) });

    const run = await orchestrator.startGeneration({ jobId: job.id });
    const parked = await jobs.getById(job.id);
    expect(parked).toMatchObject({ status: "needs-itinerary-confirmation" });
    expect(parked?.eveSessionId).toBe(run.sessionId);
    expect(parked?.eveRunId).toBe(run.runId);
    expect(parked?.pendingInputRequestId).toBeTruthy();
    expect(events.map(event => event.type)).toContain("waiting");

    await orchestrator.resumeGeneration({ jobId: job.id, action: approve });

    const resumed = await jobs.getById(job.id);
    // The mockModel agent idles mid-pipeline, so with the stall nudge the job
    // either rests at composing-map or was pushed further/fails — both are
    // valid live-runtime outcomes; the park and resume path is what's pinned.
    expect(["composing-map", "failed", "ready"]).toContain(resumed?.status);
    expect(resumed?.pendingInputRequestId).toBeUndefined();
    const sequences = events.map(event => event.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
    expect(events.map(event => event.type)).toEqual(expect.arrayContaining(["step.started", "step.completed", "waiting", "step.started"]));

    // Leave the runtime clean: cancel the still-live session.
    await orchestrator.cancelGeneration(job.id);
    expect((await jobs.getById(job.id))?.status).toBe("cancelled");
  }, 180_000);
});
