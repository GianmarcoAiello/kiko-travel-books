import { Client } from "eve/client";
import type { CancelSessionResult, InputResponse, MessageStreamEvent } from "eve/client";
import type { GuideJob, JobEvent } from "@/domain/guide-job";
import { DomainTransitionError } from "@/domain/errors";
import type { UserAction } from "@/domain/states";
import type { GuideJobRepository } from "@/ports/persistence";
import type { GenerationOrchestrator } from "./generation-orchestrator";
import type { EventBridge, RuntimeEvent } from "./event-bridge";

/** Default eve dev target provided by the withEve mount on the Next.js origin. */
const DEFAULT_EVE_HOST = "http://127.0.0.1:3000";
/** Delay between bounded durable-stream polls while the observed turn has not reached a boundary. */
const STREAM_POLL_MS = 250;

/** Structural surface of the eve HTTP client this adapter depends on. The real `Client` from `eve/client` satisfies it; tests inject fakes. */
export interface EveClient { readonly sessions: EveSessionsApi; }
export interface EveSessionsApi {
  create(input: { message: string }): Promise<EveCreatedSession>;
  attach(sessionId: string, options?: { streamIndex?: number }): EveSessionHandle;
}
export interface EveCreatedSession { readonly response: { readonly sessionId: string }; readonly session: EveSessionHandle; }
export interface EveSessionSnapshot {
  readonly events: readonly MessageStreamEvent[];
  readonly session: { readonly sessionId: string; readonly streamIndex: number };
}
export interface EveSessionHandle {
  readonly state: { readonly sessionId: string; readonly streamIndex: number };
  send(message: string): Promise<unknown>;
  respond(inputResponses: readonly InputResponse[]): Promise<{ readonly sessionId: string }>;
  cancel(options?: { turnId?: string }): Promise<CancelSessionResult>;
  snapshot(options?: { signal?: AbortSignal }): Promise<EveSessionSnapshot>;
}

export type EveGenerationDependencies = {
  jobs: GuideJobRepository;
  events?: EventBridge;
  /** Injected eve client. When omitted, a real `Client` is built from `host` / EVE_BASE_URL / the default dev host. */
  client?: EveClient;
  host?: string;
};

/**
 * eve tool calls that advance the guide pipeline, mapped to their public step
 * key and their position in the canonical chain below.
 */
const TOOL_STEPS: Record<string, { stepKey: string; chainIndex: number }> = {
  generate_guide_plan: { stepKey: "plan", chainIndex: 0 },
  research_place: { stepKey: "research", chainIndex: 1 },
  compose_content: { stepKey: "compose", chainIndex: 2 },
  resolve_assets: { stepKey: "assets", chainIndex: 3 },
  compose_map: { stepKey: "map", chainIndex: 4 },
  render_and_validate: { stepKey: "render", chainIndex: 5 },
  publish_guide: { stepKey: "publish", chainIndex: 6 },
};

/** Canonical transition chain from `queued` to `ready`; the runtime's tool calls walk it forward slice by slice. */
const CHAIN_TO_READY: readonly JobEvent[] = [
  { type: "planning.started" },
  { type: "researching.started" },
  { type: "composition.started" },
  { type: "assets.started" },
  { type: "map.started" },
  { type: "rendering.started" },
  { type: "validation.started" },
  { type: "job.ready" },
];
/** Canonical chain that lands a job on `needs-itinerary-confirmation` when the agent parks on the itinerary question. */
const CHAIN_TO_PAUSE: readonly JobEvent[] = [{ type: "normalization.started" }, { type: "itinerary.ambiguous" }];

/** Durable stream events that end the turn the orchestrator is observing. */
const TURN_BOUNDARY_EVENTS = new Set(["turn.completed", "turn.failed", "turn.cancelled", "session.waiting", "session.completed", "session.failed"]);

const delay = (ms: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, ms); });

/** Per-read abort timeout: doubles as the dev-fetch dedupe opt-out (see drainTurn). */
const SNAPSHOT_TIMEOUT_MS = 30_000;

/**
 * A turn that ends without a park while the job still sits in a pre-ready
 * pipeline status means the agent stalled (chatting instead of calling the
 * next tool). These follow-up messages push it back onto the pipeline before
 * the job is failed; without them a chatty model strands the family.
 */
const STALL_NUDGE_LIMIT = 4;
const STALL_NUDGE =
  "Non aspettare conferme e non porre domande: prosegui ORA con la pipeline della guida " +
  "chiamando il prossimo strumento nell'ordine (generate_guide_plan, research_place, " +
  "compose_content, resolve_assets, compose_map, render_and_validate, publish_guide). " +
  "La prima chiamata a research_place mette il turno in pausa per l'approvazione della famiglia. " +
  "Se uno strumento ha fallito, non fermarti a spiegarlo: salta quello strumento e chiama il successivo.";
/** Failure code when the agent stalls past the nudge budget before the guide is ready. */
const AGENT_STALLED = "AGENT_STALLED";
/**
 * Freeform answer to a parked ask_question: the brief is already the confirmed
 * itinerary, so the only approval semantic the orchestrator carries is
 * "generate the full guide from what was shared".
 */
const APPROVAL_FREEFORM_REPLY =
  "Non porre altre domande. L'itinerario è confermato: chiama subito " +
  "`generate_guide_plan` con il brief JSON condiviso nel primo messaggio, poi " +
  "prosegui con la pipeline (research_place, compose_content, resolve_assets, " +
  "compose_map, render_and_validate, publish_guide) fino alla guida pronta.";

/** Pipeline statuses a stalled turn can strand: any turn that ends here without a park earns a nudge. */
const STALLABLE_STATUSES = new Set([
  "needs-itinerary-confirmation",
  "queued",
  "planning",
  "researching",
  "composing",
  "generating-assets",
  "composing-map",
  "rendering",
  "validating",
]);

type TurnObservation = { runId?: string; pausedRequestId?: string };

/**
 * Durable `GenerationOrchestrator` over the eve HTTP client: each job's
 * generation runs as one eve session (the first turn carries the guide brief
 * as JSON), the session's durable stream is translated into job transitions
 * and sequenced public events, and HITL parks are bridged through the
 * repository so pause/resume survives orchestrator restarts.
 */
export class EveGenerationOrchestrator implements GenerationOrchestrator {
  constructor(private readonly deps: EveGenerationDependencies) {}

  async startGeneration({ jobId }: { jobId: string }): Promise<{ sessionId: string; runId: string }> {
    const job = await this.load(jobId);
    if (job.eveSessionId) return { sessionId: job.eveSessionId, runId: job.eveRunId ?? job.eveSessionId };
    const client = await this.getClient();
    // The first user turn carries the guide brief as JSON behind an imperative
    // instruction: a bare JSON blob reads as chat data and models start asking
    // questions instead of running the pipeline (see agent/agent.ts).
    const { session } = await client.sessions.create({
      message:
        "Genera una guida Kiko Travel Books. Il brief qui sotto contiene: " +
        "`request` (un GuideRequest v1 completo e già validato: usa i suoi campi e " +
        "identificatori ESATTAMENTE come forniti, nessuna modifica a id, collection, " +
        "trip o editorialFocus), più `jobId` e `ownerId` dell'applicazione: passali " +
        "invariati a `generate_guide_plan`. Non porre domande preliminari. Brief: " +
        JSON.stringify({ request: job.request, jobId: job.id, ownerId: job.ownerId }),
    });
    const sessionId = session.state.sessionId;
    // Bind the session before observing the turn: a crash after create must
    // still leave the durable session discoverable through the job record.
    await this.patch(jobId, { eveSessionId: sessionId });
    const observation = await this.drainToDecision(sessionId, session, jobId);
    // eve has no separate run identity: the observed turn id is the closest
    // run handle, and the session id is the fallback when no turn was seen.
    const runId = observation.runId ?? sessionId;
    await this.patch(jobId, { eveRunId: runId });
    return { sessionId, runId };
  }

  async resumeGeneration({ jobId, action }: { jobId: string; action: UserAction }): Promise<void> {
    const job = await this.load(jobId);
    if (!job.eveSessionId) throw new Error("generation has not been started");
    if (action.type !== "approve-itinerary") throw new Error("unsupported user action");
    // Direct orchestrator callers arrive with the job still parked on the
    // itinerary gate; walk the same legal path the approve route takes. From
    // `queued` (route-driven flow) the event is not legal and is skipped.
    await this.walk(job, [{ type: "itinerary.confirmed" }]);
    const session = await this.reattach(job.eveSessionId);
    // Each pipeline gate (itinerary confirmation, tool approvals) parks once,
    // so an approve with no stored request re-discovers the newest park from
    // the durable stream — the drain that would have recorded it may have been
    // killed by the function limit before observing it.
    let requestId = job.pendingInputRequestId ?? undefined;
    if (!requestId) requestId = await this.discoverPendingRequest(job.eveSessionId);
    if (!requestId) return; // nothing parked: repeat resumes are a no-op
    // Clear the stored request before answering so a concurrent or repeated
    // resume cannot answer the same park twice.
    if (job.pendingInputRequestId) await this.dropPendingInput(jobId);
    const answer = await this.answerFor(job.eveSessionId, requestId, action);
    console.log(`[orchestrator] responding to ${requestId} with ${JSON.stringify(answer)}`);
    await session.respond([answer]);
    console.log(`[orchestrator] respond accepted for ${requestId}`);
    await this.drainToDecision(job.eveSessionId, session, jobId);
  }

  /** Finds the newest unanswered input request in the session's durable stream. */
  private async discoverPendingRequest(sessionId: string): Promise<string | undefined> {
    const client = await this.getClient();
    const probe = client.sessions.attach(sessionId);
    const snapshot = await probe.snapshot({ signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS) });
    const requests: Array<{ requestId: string; at: string; kind: string }> = [];
    const answered = new Set<string>();
    for (const event of snapshot.events) {
      if (event.type === "input.requested") {
        for (const request of event.data.requests) requests.push({ requestId: request.requestId, at: event.meta?.at ?? "", kind: request.kind });
      } else if (event.type === "input.resolved") {
        for (const resolution of event.data.resolutions) answered.add(resolution.requestId);
      }
    }
    console.log(`[orchestrator] discover on ${sessionId}: ${requests.length} requested, ${answered.size} resolved, kinds=${JSON.stringify(requests.map(r => ({ id: r.requestId.slice(-8), kind: r.kind, at: r.at })))}`);
    const pending = requests
      .filter(request => !answered.has(request.requestId))
      .sort((a, b) => b.at.localeCompare(a.at))[0]?.requestId;
    // logged by callers; keep this function pure-ish
    console.log(`[orchestrator] discover result: pending=${pending ?? "none"}`);
    return pending;
  }

  /**
   * Builds the input response for the parked request: approval-gated tool calls
   * resolve with the approve option, while ask_question parks answer freeform —
   * the model invents its own options (never ours), so an optionId guess would
   * not match. The parked request's kind is read back from the session's
   * durable stream, which outlives any orchestrator restart.
   */
  private async answerFor(sessionId: string, requestId: string, action: UserAction & { type: "approve-itinerary" }): Promise<InputResponse> {
    const client = await this.getClient();
    const probe = client.sessions.attach(sessionId);
    const snapshot = await probe.snapshot({ signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS) });
    const parked = snapshot.events
      .flatMap(event => (event.type === "input.requested" ? [...event.data.requests] : []))
      .find(candidate => candidate.requestId === requestId);
    console.log(`[orchestrator] answerFor ${requestId}: parked=${parked ? parked.kind : "NOT-FOUND"} kind, options=${JSON.stringify((parked as { options?: unknown } | undefined)?.options ?? null)}`);
    if (parked?.kind === "tool-approval") return { requestId, optionId: action.approvalId ?? "approve" };
    return { requestId, text: APPROVAL_FREEFORM_REPLY };
  }

  async cancelGeneration(jobId: string): Promise<void> {
    const job = await this.load(jobId);
    if (job.eveSessionId) {
      const client = await this.getClient();
      await client.sessions.attach(job.eveSessionId).cancel();
    }
    await this.walk(job, [{ type: "job.cancelled" }]);
  }

  /**
   * Polls the session's durable stream via cursor-consistent snapshot reads
   * until the observed turn reaches a boundary, translating each event into
   * job transitions and public events along the way. Snapshots are finite
   * requests that repeat events from index 0, so `seen` counts the events
   * already translated and each poll handles only the new tail.
   *
   * Every read carries an abort signal: Next.js's dev-server fetch dedupe
   * only opts requests that carry a signal out of response caching, and a
   * deduped streaming read replays the first response forever. The timeout
   * doubles as a stall guard — an aborted poll is retried on the next pass
   * since snapshots are cursor-consistent and side-effect free.
   */
  private async drainTurn(session: EveSessionHandle, jobId: string): Promise<TurnObservation> {
    const observation: TurnObservation = {};
    // Snapshots always return events from index 0, so translation starts at
    // the handle's cursor: zero for a fresh session, the reattach tail for a
    // resumed one.
    let seen = session.state.streamIndex;
    for (;;) {
      let snapshot: EveSessionSnapshot;
      try {
        snapshot = await session.snapshot({ signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS) });
      } catch {
        await delay(STREAM_POLL_MS);
        continue;
      }
      const events = snapshot.events.slice(seen);
      seen = snapshot.session.streamIndex;
      let boundary = false;
      for (const event of events) {
        if (TURN_BOUNDARY_EVENTS.has(event.type)) boundary = true;
        if (event.type === "turn.started" && observation.runId === undefined) observation.runId = event.data.turnId;
        if (event.type === "input.requested" && observation.pausedRequestId === undefined) {
          // Two family decision points park a job here: an explicit ask_question
          // (kind "question") and any approval-gated tool call (kind
          // "tool-approval" — research_place's itinerary gate). Both answer
          // through session.respond with the request id and an option id.
          const request = event.data.requests.find(
            candidate => candidate.kind === "question" || candidate.kind === "tool-approval",
          );
          if (request) {
            observation.pausedRequestId = request.requestId;
            await this.pause(jobId, request.requestId);
          }
        }
        await this.translateTools(event, jobId);
        if (event.type === "session.completed") await this.complete(jobId);
        if (event.type === "turn.failed" || event.type === "session.failed") await this.fail(jobId, event.data.code);
      }
      if (boundary) return observation;
      await delay(STREAM_POLL_MS);
    }
  }

  /**
   * Drains the turn, and if it ends without a park while the job still sits in
   * a stallable pipeline status, nudges the agent back onto the pipeline with a
   * follow-up message (bounded), so a chatty model cannot strand the job
   * mid-pipeline. Parks return immediately: their status is in the stallable
   * set, but the pending request takes precedence.
   */
  private async drainToDecision(sessionId: string, session: EveSessionHandle, jobId: string): Promise<TurnObservation> {
    let handle = session;
    for (let nudges = 0; ; nudges += 1) {
      const observation = await this.drainTurn(handle, jobId);
      if (observation.pausedRequestId) return observation;
      const after = (await this.load(jobId)).status;
      if (!STALLABLE_STATUSES.has(after)) return observation;
      if (nudges >= STALL_NUDGE_LIMIT) {
        await this.fail(jobId, AGENT_STALLED);
        return observation;
      }
      handle = await this.reattach(sessionId);
      await handle.send(STALL_NUDGE);
    }
  }

  private async pause(jobId: string, requestId: string): Promise<void> {
    const job = await this.load(jobId);
    const paused = await this.walk(job, CHAIN_TO_PAUSE);
    await this.patch(jobId, { pendingInputRequestId: requestId });
    await this.emit({ jobId, type: "waiting" }, paused);
  }

  private async complete(jobId: string): Promise<void> {
    const job = await this.load(jobId);
    const final = await this.walk(job, CHAIN_TO_READY);
    await this.emit({ jobId, type: "workflow.completed" }, final);
  }

  private async fail(jobId: string, errorCode: string): Promise<void> {
    const job = await this.load(jobId);
    const final = await this.walk(job, [{ type: "job.failed" }]);
    await this.emit({ jobId, type: "workflow.failed", errorCode }, final);
  }

  /** Maps pipeline tool calls onto the canonical chain up to their step, then publishes the public step events. */
  private async translateTools(event: MessageStreamEvent, jobId: string): Promise<void> {
    if (event.type === "actions.requested") {
      for (const action of event.data.actions) {
        const step = action.kind === "tool-call" ? TOOL_STEPS[action.toolName] : undefined;
        if (!step) continue;
        const job = await this.load(jobId);
        const started = await this.walk(job, CHAIN_TO_READY.slice(0, step.chainIndex + 1));
        await this.emit({ jobId, type: "step.started", stepKey: step.stepKey }, started);
      }
      return;
    }
    if (event.type === "action.result") {
      const result = event.data.result;
      if (result.kind !== "tool-result") return;
      const step = TOOL_STEPS[result.toolName];
      if (!step) return;
      await this.emit({ jobId, type: "step.completed", stepKey: step.stepKey });
      // Publishing is the pipeline's last tool: its result walks the job to
      // ready directly. The session never emits session.completed (it stays
      // parked on session.waiting), so waiting for it would strand finished
      // jobs at validating.
      if (result.toolName === "publish_guide") {
        const job = await this.load(jobId);
        const final = await this.walk(job, CHAIN_TO_READY);
        await this.emit({ jobId, type: "workflow.completed" }, final);
      }
    }
  }

  /** Applies a chain of domain transitions, skipping events the current status does not allow: the runtime may observe steps out of canonical order. */
  private async walk(job: GuideJob, events: readonly JobEvent[]): Promise<GuideJob> {
    let current = job;
    for (const event of events) {
      try {
        current = await this.deps.jobs.transition(current.id, event, current.version);
      } catch (error) {
        if (!(error instanceof DomainTransitionError)) throw error;
      }
    }
    return current;
  }

  private async patch(jobId: string, changes: Partial<GuideJob>): Promise<GuideJob> {
    const current = await this.load(jobId);
    return this.deps.jobs.update({ ...current, ...changes });
  }

  private async dropPendingInput(jobId: string): Promise<void> {
    const current = await this.load(jobId);
    const { pendingInputRequestId: _dropped, ...rest } = current;
    await this.deps.jobs.update(rest);
  }

  private async emit(runtime: RuntimeEvent, job?: GuideJob): Promise<void> {
    const current = job ?? await this.load(runtime.jobId);
    await this.deps.events?.emit(runtime, { status: current.status, phase: current.phase });
  }

  private async load(jobId: string): Promise<GuideJob> {
    const job = await this.deps.jobs.getById(jobId);
    if (!job) throw new Error(`job not found: ${jobId}`);
    return job;
  }

  /** Reattaches to a durable session positioned past the history the job already reflects, so replays never double-translate. */
  private async reattach(sessionId: string): Promise<EveSessionHandle> {
    const client = await this.getClient();
    const probe = client.sessions.attach(sessionId);
    // The signal keeps the probe out of the dev-server fetch dedupe (see drainTurn).
    const tail = (await probe.snapshot({ signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS) })).session.streamIndex;
    if (tail === 0) return probe;
    return client.sessions.attach(sessionId, { streamIndex: tail });
  }

  private async getClient(): Promise<EveClient> {
    if (this.deps.client) return this.deps.client;
    // On Vercel the Next.js runtime reaches the eve service through the public
    // origin (withEve routes /eve/v1/** to the service) and the channel auth walk
    // expects the deployment's Vercel OIDC credential for server-to-server calls.
    if (process.env.VERCEL) {
      const { getVercelOidcToken } = await import("@vercel/oidc");
      return new Client({
        host: this.deps.host ?? process.env.EVE_BASE_URL ?? DEFAULT_EVE_HOST,
        auth: { vercelOidc: { token: async () => await getVercelOidcToken() } },
      });
    }
    return new Client({ host: this.deps.host ?? process.env.EVE_BASE_URL ?? DEFAULT_EVE_HOST });
  }
}
