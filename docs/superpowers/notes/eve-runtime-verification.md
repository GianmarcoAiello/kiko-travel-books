# eve runtime verification (Task 1)

Everything below was verified directly from the installed package
(`node_modules/eve@0.42.0`) — its `package.json`, bundled `docs/`, compiled
`dist/src/**`, and the CLI's own `--help` output — not from memory or the
public website. Where a claim needed a live run to prove, that limitation is
called out explicitly instead of assumed away.

## Installed version

```
$ node -p "require('./node_modules/eve/package.json').version"
0.42.0
```

License: Apache-2.0. `package.json` marks the package `"type": "module"`.

## Hard Node.js >=24 requirement (load-bearing finding)

`node_modules/eve/package.json` declares:

```json
"engines": { "node": ">=24" }
```

This is not just an npm-install warning. `node_modules/eve/bin/eve.js` calls
`assertSupportedNodeVersion()` unconditionally as the very first step of
`runEveCli()`, the single entry point every CLI subcommand goes through
(`init`, `dev`, `start`, `build`, `eval`, `set`, `info`, ...). Reproduced
directly in this sandbox (Node v22.23.2 installed, no Node 24 available):

```
$ node node_modules/eve/bin/eve.js --help
eve requires Node.js >=24. You are running v22.23.2. Please install a
compatible Node.js version and try again.
```

Every published eve version checked (0.10.0 through 0.42.0, via `npm view
eve@<version> engines`) declares the same `>=24` requirement, so pinning to
an older eve release does not avoid this.

Consequence for this task: the eve CLI — including `eve dev` (the local
server) and `eve eval` (which also boots a local dev server; see
`docs/evals/running.mdx`) — cannot run in this sandbox. There is no
documented public API to construct or drive a live eve session in-process
outside a CLI-booted server. `tests/smoke/eve-runtime.test.ts` is scoped
accordingly: it verifies authored module shape, a tool's `execute` called
directly, and the scripted `mockModel` sequence's own `doGenerate` calls —
not a live pause/resume proof against the running eve HTTP+NDJSON protocol
described in `docs/concepts/sessions-runs-and-streaming.md`.

One thing is *not* gated by the CLI: `require()`/`import`-ing
`node_modules/eve/dist/src/index.js` (and its subpath exports, e.g.
`eve/tools`, `eve/evals`) under Node 22 works with no error — the version
gate lives only in `bin/eve.js`, not in the library entry points. That is
what makes `agent/agent.ts` and `agent/tools/report_progress.ts` typecheck-
and unit-testable here even though they cannot be *run* under the real
harness.

**Fix for local/CI use**: install Node 24+ (`nvm install 24 && nvm use 24`,
or `brew install node@24`) before running any `eve` CLI command for this
project. This finding has also been recorded in the operator's cross-session
memory file per an explicit request during this task.

## Verified public API surface

All of the following were confirmed against `node_modules/eve/docs/**` and
the compiled `.d.ts` files under `node_modules/eve/dist/src/public/**`
(not just prose):

- `defineAgent` — from `eve` (root export). Authored in `agent/agent.ts` as
  a default export. Signature:
  `defineAgent<TAgent extends AgentDefinition>(definition: ExactDefinition<TAgent, AgentDefinition>): DefinedAgent<TAgent>`.
  It returns the definition unchanged (brand-stamped), preserving its
  literal type — there is no implicit `name` field; identity comes from
  `manifest.agentId` at compile time.
- `defineTool` — from `eve/tools`. Authored per-file under `agent/tools/`;
  the filename slug (no extension) is the model-facing tool name. Requires
  `description` and `inputSchema` (Zod / any Standard Schema / plain JSON
  Schema); `execute(input, ctx)` may be sync, async, or an async generator.
  Optional `outputSchema`, `approval`, `toModelOutput`. `defineTool` "stamps
  a brand that lifecycle code validates; it rejects raw object literals" —
  but structurally the returned value still exposes `description`,
  `inputSchema`, `execute`, etc., so calling `.execute(input, ctx)` directly
  in a test works without booting eve.
- `ToolContext` (exported from `eve/tools`) — passed as `execute`'s second
  argument: `session`, `callId`, `toolName`, `abortSignal`, `getSandbox()`,
  `getSkill(id)`, `getToken()`, `requireAuth()`.
- `mockModel` — from `eve/evals`. `mockModel(input?: MockModelOptions |
  MockModelResponder | string): LanguageModel`. Confirmed in
  `dist/src/evals/mock-model.js` that it wraps `MockLanguageModelV3` from
  `ai/test`, so the object it returns exposes the same AI SDK v3 provider
  surface (`doGenerate`, `doStream`) eve's runtime calls. A `respond`
  callback receives `{ messages, userMessages, lastUserMessage,
  userMessageCount, tools, toolResults }`, where each `MockModelToolResult`
  carries `{ id, name, output, isError }` — critically including `name`,
  which is what lets one script disambiguate results across several
  scripted tool calls (used in `agent/agent.ts` to tell `report_progress`
  apart from `ask_question`).
- `ask_question` — a built-in tool (no import needed), part of eve's default
  tool set (`docs/concepts/built-in-tools.md`, `docs/tools/human-in-the-loop.md`).
  Called by the model with `{ prompt, options?, allowFreeform? }`; confirmed
  the exact input schema in
  `dist/src/runtime/framework-tools/ask-question.js`:
  `inputRequestSchema.omit({ action, display, kind, requestId })`, i.e.
  `{ prompt: string; options?: { id, label, description?, style? }[];
  allowFreeform?: boolean }`. It has no `execute`; calling it is what
  durably parks a turn at `session.waiting` (an `input.requested` stream
  event) until a person answers via `inputResponses` or a matching
  follow-up message.
- `agent/instructions.md` — the always-on system prompt at the agent root;
  confirmed required (`docs/getting-started.mdx`: "A minimal agent needs
  `instructions.md`; `agent.ts` is optional when the defaults are
  sufficient").

## Execution model (as documented, not independently re-verified end to end)

Session (durable, long-lived) -> turn (one user message plus everything it
triggers) -> step (one model call plus its tool calls, a durable
checkpoint). Built on the open-source Workflow SDK; authors never call
workflow primitives directly. Human-in-the-loop (approvals and
`ask_question`) share one pause/resume protocol: the run parks at
`session.waiting`, durably, and resumes exactly where it left off once
answered — including across a process restart, because nothing is held in
memory while parked. This framing is consistent with, and does not
contradict, the "eve coordinates workflow steps, waits, resumption, tool
calls, sub-agents, and runtime events" language already in
`docs/superpowers/specs/2026-08-21-kiko-travel-books-mvp-architecture.md`
(line 53), so that spec was left unmodified. The one nuance worth flagging
for later tasks: eve's real mechanism is a session/turn/tool-call loop, not
an explicit `step()` API an author calls — durability and pausing are
framework-owned side effects of using the built-in tools (`ask_question`,
approval-gated tools) and eve's own turn machinery, not something
`GenerationOrchestrator` will invoke as a discrete primitive.

## Local commands (from this task's `package.json`)

- `npm run dev` -> `next dev`
- `npm run build` -> `next build`
- `npm test` -> `vitest run`
- `npm run test:watch` -> `vitest`
- `npm run typecheck` -> `tsc --noEmit`

None of these boot the eve CLI directly, so none are blocked by the Node
>=24 gate in this sandbox. Running the actual agent (`eve dev`, `eve eval`,
`eve build`) requires Node 24+ and is out of scope for what could be
verified here.

## Deployment assumptions (documented, not exercised)

- Production execution model is Vercel Workflow; local dev persists workflow
  state to disk under `.eve/.workflow-data` (ignored via `.gitignore`).
- Model routing defaults to the Vercel AI Gateway (`AI_GATEWAY_API_KEY` or
  `VERCEL_OIDC_TOKEN`), per `.env.example`; a direct provider key
  (e.g. `ANTHROPIC_API_KEY`) is only needed if `agent/agent.ts` is later
  changed to use a direct `LanguageModel` instead of a Gateway model id or
  `mockModel`.
- `GET /eve/v1/info` and the session HTTP+NDJSON API
  (`docs/concepts/sessions-runs-and-streaming.md`) are the stable surface a
  future `GenerationOrchestrator` adapter would call; none of this was
  exercised live here because it requires the CLI-booted dev server.

## Limitations of what this task actually proved

- No live eve session, turn, or HITL pause/resume was executed against the
  real runtime. `tests/smoke/eve-runtime.test.ts` calls the mock model's
  `doGenerate` and the tool's `execute` directly, in-process, which proves
  the authored logic is well-typed and behaves as scripted — it does not
  prove eve's server-side turn/session machinery itself parks and resumes
  correctly.
- `eve eval`, which would otherwise be the natural way to drive this exact
  scenario through the real HTTP protocol, also requires the CLI and is
  therefore equally blocked by the Node >=24 gate.
- This verification is scoped to what bundled docs, compiled `.d.ts` files,
  compiled `.js` source, and `--help` output show; no eve source comments or
  undocumented internals were treated as a public contract.

## Task 6 addendum: real agent, mount, and first live proofs (2026-08-24)

Node 24 became available (`~/.nvm/versions/node/v24.19.0`), so the CLI gate
from above no longer blocks local runs. Everything below was executed live.

### withEve mount is config-level, not an `app/` route

`docs/guides/frontend/nextjs.mdx` and `eve/dist/src/public/next/index.js`
confirm `withEve()` prescribes **no route file under `app/`**: it wraps
`next.config.ts`, emits rewrites for `/eve/v1/*`, and during dev resolves a
spawned eve dev server destination. The project had no `next.config.*`; one was
created wrapping `withEve(nextConfig)`.

### Boot proof (Node 24)

```
$ export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH" && npm run dev
▲ Next.js 16.3.1 (Turbopack)  ✓ Ready
[eve:dev] server listening at http://127.0.0.1:<port>/
$ curl -i http://localhost:3000/eve/v1/health
HTTP/1.1 200 OK  {"ok":true,"status":"ready","workflowId":"workflow//eve//workflowEntry"}
```

### First live scripted HITL turn (mockModel agent, real HTTP+NDJSON)

Driven by `Client` from `eve/client` against `http://localhost:3000`
(session `wrun_…`), sending `fixtures/japan/japan-a-first-explorer.v1.json`
as the message body:

- Turn 1 events: `session.started,turn.started,message.received,step.started,
  actions.requested,action.result,step.completed,input.requested,
  turn.completed,session.waiting`. `generate_guide_plan` really executed the
  workflow steps against the artifact store (output carried real artifact ids;
  owner resolved to eve's `local-dev` principal). The pause was a genuine
  built-in question: `input.requested` with `kind: "question"` and the Italian
  itinerary prompt.
- Turn 2 after `session.respond([{requestId, optionId:"approve"}])`:
  `input.resolved,turn.started,…,action.result` — `compose_map` executed
  (794x1123 SVG, 2 markers) — then the final assistant summary. The durable
  park/resume loop works end to end on this runtime.
- A repeat run returned `itineraryReused: true` from the live runtime,
  demonstrating cross-call idempotent artifact reuse.

### Live model turn (best effort): blocked by billing, not auth

With `KIKO_MODEL_NAME=anthropic/claude-haiku-4.5`, the turn authenticated
through the AI Gateway using `VERCEL_OIDC_TOKEN` but the Gateway rejected the
request: "AI Gateway requires a valid credit card on file to service requests"
(`step.failed` code `MODEL_CALL_FAILED`). Routing/wiring is proven up to the
Gateway; an actual completion needs billing enabled on the Vercel team.

### Compiler finding: native deps need `build.externalDependencies`

First boot failed: eve's Rolldown bundler walked `render_and_validate →
ChromiumGuideRenderer → import("playwright")` into playwright's native
`fsevents` binary and died with `UNLOADABLE_DEPENDENCY`. Fix (per eve's own
hint and `docs/agent-config.md`): `build: { externalDependencies: ["playwright"] }`
in `agent/agent.ts`. Relatedly, `eve dev` auto-installed `just-bash` into
`package.json` as an optional dependency of its own; that mutation was reverted
from this task's commit.

### Agent/tool decisions recorded here for future tasks

- `agent.ts` selects `model` from `KIKO_MODEL_NAME` (plain Gateway id) and
  falls back to the deterministic `mockModel` script when unset, so offline
  boot proofs and smoke tests exercise the same tool flow including the
  mandatory `ask_question` confirmation pause.
- Tools wrap the real application layer (`normalizeStep`/`planStep`/`mapStep`,
  `ExaResearchProvider`, `ModelContentComposer`, asset pipeline +
  `GatewayImageProvider`, Chromium render pipeline + `PdfLibDocumentInspector`,
  `publishStep`) through `agent/lib/generation-runtime.ts`, which also holds a
  per-job session registry and the MVP memory-backed `ArtifactService`. The
  placeholder step bodies (`researchStep`/`composeStep`/`assetsStep`) are
  bypassed by design.
- Not yet exercised live (needs provider credentials / a Chromium binary):
  `research_place` success path, `compose_content`, `resolve_assets`,
  `render_and_validate`, `publish_guide`. Their logic is covered by the
  existing service-level suites; end-to-end coverage lands with the live-key
  environment.
