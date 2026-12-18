# Kiko MVP Real Integrations Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn the contract-complete codebase into a working MVP: real persistence (Neon Postgres + Vercel Blob), real providers (AI Gateway models/research/images), real Chromium PDF rendering, real durable eve agent/orchestration, Clerk auth, staging deploy + acceptance.

**Architecture:** Same hexagonal boundaries already in `src/` — new adapters implement existing ports; composition root (`app/api/guides/runtime.ts`) selects real adapters when env vars are present, memory adapters otherwise (tests). eve runs mounted in the Next.js app (`withEve`, same-origin `/eve/v1/*`); orchestrator drives it server-side via `eve/client`.

**Tech Stack:** Neon Postgres (`@neondatabase/serverless`), `@vercel/blob` private access, Playwright Chromium + `pdf-lib`, AI SDK v7 via AI Gateway (plain `"provider/model"` ids), Exa (eve `web_search` default) for grounding, Clerk, eve 0.42.0 on Node >=24.

**Spec:** `docs/superpowers/specs/2026-08-21-kiko-travel-books-mvp-architecture.md`; prior plan: `2026-08-21-kiko-travel-books-mvp.md` (tasks 1–13 done at contract level).

**Companion notes:** [simple architecture schema](../notes/mvp-architecture-simple.md) · [costs & zero-cost exit paths](../notes/mvp-costs-exit-paths.md)

## Global Constraints

- No provider SDK calls in domain/application modules — adapters only.
- Never commit secrets or child personal data; env vars only.
- All writes idempotent (existing keys/versions return existing results).
- Artifacts immutable once `available`; storage namespaced `env/owner/job/artifact`.
- Before touching `app/` code read relevant guides in `node_modules/next/dist/docs/` (breaking-changes Next).
- eve CLI requires Node >=24: use `nvm use 24` for any `eve` command.
- Fetch current Gateway model IDs at implementation time (`curl -s https://ai-gateway.vercel.sh/v1/models`); never trust remembered ids.
- Integration tests gated on env vars (`DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `AI_GATEWAY_API_KEY`) skip cleanly when absent.

---

### Task 1: Provisioning and environment

**Files:** Modify `.env.example`; Create `.nvmrc` (`24`).

- [x] Run `vercel link` (project not linked yet; CLI authed as <vercel-account-redacted>).
- [x] Marketplace sequence per category: `vercel integration discover --category data`, then `vercel integration add neon --yes --no-claim`. If browser step is required → STOP and ask user to finish, then continue.
- [x] Enable Vercel Blob store (dashboard Storage tab if CLI path unavailable) → `BLOB_READ_WRITE_TOKEN`.
- [x] `vercel integration add clerk --yes --no-claim` (same stop-and-ask rule).
- [x] `vercel env add AI_GATEWAY_API_KEY` (value from user; never echo).
- [ ] `vercel env add EXA_API_KEY` (optional; live research smoke stays skipped until added).
- [x] `vercel env pull .env.local --yes`; extend `.env.example` with every new var name (empty values).
- [x] `vercel env add KIKO_MODEL_NAME` + `KIKO_IMAGE_MODEL_NAME` (ids verified against live Gateway catalog: `zai/glm-5.3-flash`, `meta/muse-image-1.0`).
- [ ] `vercel env add KIKO_DOWNLOAD_SECRET` (generate with `openssl rand -hex 32`; required by the download route in production).

### Task 2: Neon Postgres adapters

**Files:** Create `src/adapters/database/schema.sql`, `src/adapters/database/neon-job-repository.ts`, `neon-artifact-catalog.ts`, `neon-event-publisher.ts`, `neon-command-store.ts`; Test `tests/integration/database/*.test.ts`.

**Interfaces:** Implement exactly `GuideJobRepository`, `ArtifactCatalog`, `GuideJobEventPublisher { publish; list(jobId, afterSequence=0) }` (see `src/ports/persistence.ts`, `src/application/services/job-event-service.ts`). New port `CommandStore { find(ownerId,key); save(ownerId,key,result) }` replacing `runtime.ts` `commandResults` Map. Add `eveSessionId?`, `eveRunId?`, `pendingInputRequestId?` to `GuideJob` (optional, serialized in `request`-adjacent column or own columns).

- [ ] Failing tests: create→getById roundtrip; transition bumps version and rejects stale `expectedVersion`; manifest lifecycle incl. `supersede` and `findByIdempotency`; event sequences increase per job and `list(after)` replays; command store returns saved result on repeat key. Gate on `DATABASE_URL` (`describe.skipIf(!process.env.DATABASE_URL)`).
- [ ] Run to verify failure. Then implement plain-SQL adapters over `neon()` (http driver), columns mapped 1:1 from `GuideJob` / `ArtifactManifest` types; events table `unique(job_id, sequence)`; optimistic concurrency via `WHERE version=$n` returning conflict error matching `ConcurrentTransitionError` semantics.
- [ ] Apply schema: `psql $DATABASE_URL -f src/adapters/database/schema.sql` (document Neon branch usage for tests).
- [ ] Tests green; typecheck; commit `feat: neon persistence adapters`.

### Task 3: Vercel Blob adapter

**Files:** Create `src/adapters/storage/blob-blob-store.ts` implementing `BlobStore` + `DownloadBlobStore`; Test `tests/integration/storage/blob-store.test.ts` (gated on `BLOB_READ_WRITE_TOKEN`).

- [ ] Failing test: put/get roundtrip preserves bytes+contentType; `createProtectedReference` returns URL expiring within `expiresInSeconds`.
- [ ] Implement with `put(...,{access:'private'})`; protected reference = HMAC-signed app route `/api/guides/{jobId}/download?artifact=&exp=&sig=` (secret `KIKO_DOWNLOAD_SECRET`, node:crypto, no new deps) so authorization stays server-side.
- [ ] Green; commit `feat: blob storage adapter`.

### Task 4: Real Chromium PDF renderer

**Files:** Create `src/adapters/providers/html-guide-template.ts` (catalog/brand layout → HTML string), `src/adapters/providers/chromium-renderer.ts` (`GuideRenderer`), `src/adapters/providers/pdf-lib-inspector.ts` (`DocumentInspector`); Modify `src/adapters/sandbox/sandbox-executor.ts` (timeout/output-size/cleanup around render); Tests `tests/integration/render/chromium-renderer.test.ts` (gate: chromium available).

- [ ] Failing test: render Japan A fixture → mediaType `application/pdf`, bytes start `%PDF-`, inspector reports page count >0, A4 dims (210×297mm ±2), status `passed`; overflow doc yields `needs-revision` + `page-overflow`.
- [ ] Implement: template renders title/modules/map SVG inline/images as `<img src=dataURI>`; Chromium `page.pdf({format:'A4', printBackground:true})` inside existing sandbox policies; overflow = measured content height exceeding page count budget (measure in page context before pdf()). Inspector uses `pdf-lib` (add dep) for count/dimensions/integrity. Install `playwright` + local `npx playwright install chromium`; note `@sparticuz/chromium` swap for Vercel packaging in Task 10.
- [ ] Determinism check: same input twice → identical byte length and text content (fonts may vary metadata).
- [ ] Green; commit `feat: chromium pdf renderer and inspector`.

### Task 5: AI Gateway providers (planner, composer, research, images)

**Files:** Create `src/adapters/providers/gateway-model-runtime.ts` (`StructuredModelRuntime` via AI SDK v7 `generateText`/structured output with `"provider/model"` id + zod schema), `exa-research-provider.ts` (`ResearchProvider`: Exa search+contents API → LLM summarization through gateway → grounded `ResearchResult`), `gateway-image-provider.ts` (`ImageProvider`); Tests extending `tests/integration/providers/*` (live calls gated on `AI_GATEWAY_API_KEY`).

- [ ] Verify current model IDs via gateway `/v1/models`; record chosen ids in `.env.example` comments (`KIKO_MODEL_NAME` etc. reused).
- [ ] Failing adapter tests (mocked LanguageModel via `ai/test`): invalid structured output → classified `ProviderError('invalid-output')` after ≤maxRetries; research result always has ≥1 source with url+retrievedAt; image output decoded bytes match declared mime/dimensions.
- [ ] Implement; wire planning-service/content-service to accept runtime via constructor (already port-shaped). Live smoke test gated on key, skipped otherwise.
- [ ] Green; commit `feat: ai gateway provider adapters`.

### Task 6: Real eve agent

**Files:** Rewrite `agent/instructions.md` (editorial orchestrator: receive guide brief → normalize → confirm itinerary via `ask_question` → drive pipeline tools → report progress); Modify `agent/agent.ts` (model = chosen Gateway id, skills from `catalog/editorial/age-6-8-rules.md`, tools below); Create `agent/tools/generate_guide_plan.ts`, `research_place.ts`, `compose_content.ts`, `resolve_assets.ts`, `compose_map.ts`, `render_and_validate.ts`, `publish_guide.ts` — each wraps the matching function in `src/pipeline/workflow-steps.ts` / application services (constraints deterministic, creativity in model), writes artifacts via `ArtifactService`, returns small artifact-reference JSON. Update `agent/channels/eve.ts` auth policy (Clerk-aware in Task 8; `localDev()` until then).

- [ ] Local run proof with Node 24: `nvm use 24 && eve dev` boots with Next.js (`withEve` mount per `node_modules/eve/docs/guides/frontend/nextjs*`); health `GET /eve/v1/health` OK; scripted turn reaches `ask_question` (itinerary confirm) and resumes via `inputResponses` using `Client` from `eve/client`.
- [ ] Record deviations in `docs/superpowers/notes/eve-runtime-verification.md`; commit `feat: kiko generation agent`.

### Task 7: Durable orchestrator over eve client

**Files:** Create `src/adapters/eve/eve-generation-orchestrator.ts` implementing `GenerationOrchestrator`; Modify `src/domain/guide-job.ts` (persisted eve fields from Task 2); Test `tests/integration/eve/eve-orchestrator.test.ts` (gated on running `eve dev`).

- [ ] Failing test: `startGeneration({jobId})` creates session via `new Client({host})`, persists `eveSessionId`; stream events translate → sequenced public `GuideEvent`s (reuse EventBridge); pause at `ask_question` sets job `needs-itinerary-confirmation` + stores `pendingInputRequestId`; `resumeGeneration` sends `{inputResponses:[{requestId, optionId}]}`; `cancelGeneration` → `session.cancel()` + `job.cancelled`.
- [ ] Implement against verified client API (`client.sessions.create({message})`, `session.send`, `session.stream({follow:false})` polling, `session.cancel`). Host from `EVE_BASE_URL` (default `http://127.0.0.1:3000`).
- [ ] Green locally under Node 24; typecheck; commit `feat: durable eve orchestrator`.

### Task 8: Clerk authentication

**Files:** Create `src/adapters/auth/clerk-identity-provider.ts` (`IdentityProvider`: verify Clerk session token → `{actorId: userId}`); Modify `app/` route handlers (auth header/cookie → actorId), `agent/channels/eve.ts` (verify Clerk session before browser turns), download route ownership checks. Tests `tests/unit/security/clerk-identity.test.ts` (token verification mocked), update `tests/integration/web/job-routes.test.ts`.

- [ ] Failing unit test first; implement with `@clerk/nextjs` (install via Task 1 integration env); production policy replaces `placeholderAuth()`.
- [ ] Green; commit `feat: clerk authentication`.

### Task 9: Composition root switch

**Files:** Modify `app/api/guides/runtime.ts`: env-based selection — real adapters when their env vars exist, memory otherwise; delete module-level `workflowRuns`/`commandResults` Maps in favor of `CommandStore` + persisted job fields; keep `environment` label accurate. Update `tests/integration/web/job-routes.test.ts` accordingly.

- [ ] Failing test: with fake env injected, runtime exports Neon-backed repos (class name assertion); without, memory. Implement, green, `npm test && npm run build`, commit `feat: env-based composition root`.

### Task 10: Staging deploy and acceptance

**Files:** Create `docs/operations/mvp-runbook.md` (update), `docs/operations/mvp-acceptance-report.md`; Modify original plan checkboxes.

- [ ] `eve build` (Node 24) → Vercel staging deploy (`vercel:deploy` skill, preview). If chromium packaging fails on Functions, swap to `@sparticuz/chromium` and re-test render.
- [ ] Smoke on staging: health, create job, HITL confirm, PDF download, cross-user rejection.
- [ ] Run `tests/e2e/japan-mvp.acceptance.test.ts` pointed at staging (`E2E_BASE_URL`); record durations/costs/artifact IDs in acceptance report (no secrets/prompts).
- [ ] Tick completed checkboxes in `2026-08-21-kiko-travel-books-mvp.md`; commit `test: staging acceptance evidence`.

---

## Self-review notes

- Spec coverage: replaces fakes flagged in review (orchestrator durability, renderer, providers, persistence, auth, deploy) — all mapped above.
- Type consistency: all new classes implement ports quoted verbatim from current source (read this session).
- Open risk called out in-plan: exact Gateway image-gen call shape and `@sparticuz/chromium` packaging are spike-and-record steps, not assumptions.

## Hardening additions (from 2026-08-22 technical analysis)

Folded into the task list above at execution time:

1. **Content-safety layer** → extend Task 5/6: editorial guardrails in `agent/instructions.md` + deterministic age-band validator (lexicon, sentence length, readability 6–8) emitting `ValidationIssue` code `unsafe-content` feeding bounded repair.
2. **Stuck-job reconciler** → extend Task 7: sweeper (Vercel Cron) on jobs with no event progress > N minutes; queries eve session status; classifies `failed`/`retrying`.
3. **Per-job budget metering** → extend Task 9: token/image/render-minute accounting wired into existing `usage-policy` hooks; alerts before Hobby free-tier limits.
4. **Planner eval baseline** → extend Task 6: minimal `eve evals` set measuring GuidePlan validity rate over N runs.
5. **Dead-path cleanup** → during Task 9: delete template-based `planStep` body and generic-fetch `model-runtime.ts` once real paths are wired (no dual implementations).
