# Kiko Travel Books MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deployable MVP that generates validated Japan A and Japan B travel-guide PDFs for children aged 6–8 through durable eve workflows, on-demand assets, deterministic maps, and isolated concurrent jobs.

**Architecture:** A Next.js application calls an application core that owns `GuideJob` lifecycle, authorization, idempotency, and public events. An eve adapter starts durable workflows whose steps exchange versioned artifacts through a database catalog and object storage. Creative agents produce structured plans/content/asset requirements; deterministic validators, map composition, rendering, and PDF inspection enforce constraints.

**Tech Stack:** TypeScript; Next.js; eve at the version installed and verified in Task 1; the eve-supported workflow and web-channel APIs; one database adapter; one object-storage adapter; one sandbox/PDF renderer adapter; Vitest or the repository’s selected test runner; Vercel deployment.

**Spec:** `docs/superpowers/specs/2026-08-21-kiko-travel-books-mvp-architecture.md`

## Global Constraints

- Use `GuidePlan` as the canonical editorial contract; the PDF is an output, not the source of truth.
- Treat one generation as one isolated `GuideJob` and namespace artifacts by owner or tenant, `jobId`, and artifact ID.
- Use eve for durable workflow execution, resumable user waits, typed tools, and runtime events; keep application state separate from eve workflow state.
- Give creative decisions to agents and constraints to deterministic code.
- Generate destination-specific assets on demand; pre-approve only brand and structural resources for the initial catalog.
- Compose map labels, markers, relationships, numbering, legend, and printable dimensions deterministically; generated imagery may decorate but not define map semantics.
- Keep database, object storage, eve, research, AI, asset, sandbox, and renderer dependencies behind ports and adapters.
- Initial product scope is Italian, age band 6–8, A4 portrait, standard activities, Japan A/B, PDF output, and non-navigational maps.
- Keep `GuidePlan` versioned and minimal in the MVP; do not freeze its complete field set in the first implementation.
- Make retries, step completion, artifact writes, event publication, and job transitions idempotent.
- Do not add audio, printing, travel memory, page editor, multiple languages, or an external queue unless a measured runtime constraint requires the queue.
- Do not commit secrets, raw credentials, child personal data, or unrestricted provider payloads.

---

## File map

Create the following focused modules as implementation proceeds:

```text
app/
  page.tsx                         # Configure a guide and show job state.
  guides/[jobId]/page.tsx          # Job progress, itinerary action, and download UI.
  api/guides/route.ts              # Create-guide command boundary.
  api/guides/[jobId]/route.ts      # Job query and user actions.
  api/guides/[jobId]/events/route.ts # Public event stream or replay boundary.

agent/
  agent.ts                         # eve root-agent configuration.
  instructions.md                  # Always-active orchestration instructions.
  tools/                           # Typed workflow-facing tools.
  skills/                          # Editorial and age-band references.
  subagents/                       # Only specialists justified by measured need.

src/domain/
  guide-job.ts                     # Job types and allowed transitions.
  artifacts.ts                     # Artifact metadata, lifecycle, dependencies.
  contracts.ts                     # Versioned MVP contract types.
  states.ts                        # Public and technical state values.
  errors.ts                        # Classified domain/application errors.

src/application/
  commands/                        # Create, confirm, retry, cancel, download commands.
  queries/                         # Job, progress, events, and download projections.
  services/                        # Job, artifact, workflow, and event application services.
  policies/                        # Authorization, usage, retry, and transition policies.

src/ports/
  orchestration.ts                 # GenerationOrchestrator.
  persistence.ts                   # Job repository and artifact catalog.
  storage.ts                       # BlobStore.
  providers.ts                     # Research, planner, composer, asset, renderer ports.
  validation.ts                    # Contract and production validators.

src/adapters/
  eve/                             # eve workflow, channel, and event translation.
  database/                        # Database repository and migrations.
  storage/                         # Object-storage implementation.
  providers/                       # Selected model/research/image/PDF adapters.
  sandbox/                         # Sandboxed renderer execution.

src/pipeline/
  asset-pipeline.ts                # Resolve, generate, inspect, and manifest assets.
  map-composer.ts                  # Deterministic MapBrief-to-SVG composition.
  render-pipeline.ts               # Render, inspect, validate, and bounded repair.
  workflow-steps.ts                # Application-facing step functions.

catalog/
  brand/                            # Kiko, typography, palette, markers, layout.
  activities/                       # Age-band activity templates.
  editorial/                       # Kiko voice and 6–8 rules.
fixtures/japan/
  japan-a-first-explorer.v1.json
  japan-b-nature-culture.v1.json

tests/
  unit/
  integration/
  e2e/
```

Use the exact eve filesystem layout verified in Task 1 if it differs from the conceptual `agent/` map above. Keep each file responsible for one boundary; do not place provider SDK calls in domain or application modules.

---

### Task 1: Verify the installed eve runtime and create the project skeleton

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts` (or the selected test-runner configuration)
- Create: `.gitignore`
- Create: `.env.example`
- Create: `agent/agent.ts`, `agent/instructions.md`, and the exact eve files required by the installed version
- Create: `tests/smoke/eve-runtime.test.ts`
- Modify: `docs/superpowers/specs/2026-08-21-kiko-travel-books-mvp-architecture.md` only if runtime verification invalidates a claim

**Interfaces:**
- Produces: a pinned eve dependency, a runnable local agent, and a verified note of the APIs used for steps, durable waits, typed tools, web channel, and sandbox.
- Consumes: the approved architecture spec and `node_modules/eve/docs/README.md` plus relevant bundled guides.

- [ ] **Step 1: Read the installed eve documentation before writing eve code**

Run:

```bash
node -p "require('./node_modules/eve/package.json').version" 2>/dev/null || true
find node_modules/eve/docs -maxdepth 2 -type f -print 2>/dev/null | sort
```

Read `node_modules/eve/docs/README.md` and the guides it names for agent structure, workflow steps, durable waits, channels, subagents, sandbox, and deployment. If eve is not installed, install the pinned version chosen for the project and then read the bundled documentation.

- [ ] **Step 2: Record the verified runtime surface**

Create `docs/superpowers/notes/eve-runtime-verification.md` with the installed version, exact public imports/configuration, local commands, deployment assumptions, and limitations. Record only behavior verified from the bundled docs, source, tests, or CLI help.

- [ ] **Step 3: Add the minimum project configuration**

Create the package scripts:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  }
}
```

Add TypeScript strict mode, path aliases, environment placeholders, and ignore generated files, local secrets, storage emulation data, and build output.

- [ ] **Step 4: Implement a two-step eve smoke agent**

The smoke workflow must execute one typed step, pause on a controlled user-input branch, resume after a supplied answer, and emit an application-neutral progress result. Keep the smoke output small and use no real provider.

- [ ] **Step 5: Run the smoke checks**

Run:

```bash
npm test -- tests/smoke/eve-runtime.test.ts
npm run typecheck
```

Expected: the smoke test and typecheck pass locally. If an eve API differs from the conceptual plan, update the plan’s affected signatures before continuing.

- [ ] **Step 6: Commit the verified skeleton**

```bash
git add package.json tsconfig.json vitest.config.ts .gitignore .env.example agent tests/smoke docs/superpowers/notes/eve-runtime-verification.md
 git commit -m "chore: initialize eve MVP skeleton"
```

---

### Task 2: Add versioned Japan A/B fixtures and contract validators

**Files:**
- Create: `fixtures/japan/japan-a-first-explorer.v1.json`
- Create: `fixtures/japan/japan-b-nature-culture.v1.json`
- Create: `src/domain/contracts.ts`
- Create: `src/domain/errors.ts`
- Create: `src/ports/validation.ts`
- Create: `src/validation/contract-validators.ts`
- Create: `tests/unit/contracts/japan-fixtures.test.ts`
- Create: `tests/unit/contracts/contract-validation.test.ts`

**Interfaces:**
- Produces: `GuideRequest`, `ApprovedItinerary`, `GuidePlan`, `MapBrief`, `AssetRequirement`, and `ValidationReport` types with `schemaVersion`; validators returning structured failures.
- Consumes: Task 1 TypeScript/test setup.

- [ ] **Step 1: Write fixture validation tests**

```ts
it('requires Japan A to contain Tokyo and Kyoto with a journey relationship', () => {
  const result = validateJapanFixture(japanA);
  expect(result.errors).toEqual([]);
  expect(japanA.trip.stops.map((stop) => stop.id)).toEqual(['tokyo', 'kyoto']);
  expect(japanA.trip.relationships).toContainEqual({
    from: 'Tokyo',
    to: 'Kyoto',
    kind: 'journey',
  });
});

it('requires Japan B to contain Kyoto, Arashiyama, and Nara', () => {
  const result = validateJapanFixture(japanB);
  expect(result.errors).toEqual([]);
  expect(japanB.trip.stops.map((stop) => stop.id)).toEqual([
    'kyoto',
    'arashiyama',
    'nara',
  ]);
});
```

- [ ] **Step 2: Run fixture tests to verify they fail**

Run:

```bash
npm test -- tests/unit/contracts/japan-fixtures.test.ts
```

Expected: FAIL because fixtures and validators do not exist.

- [ ] **Step 3: Implement the minimal contract types and fixtures**

Add the approved A/B fixture data from the spec. Use a shared `BaseGuideRequest` shape with explicit `schemaVersion`, `language`, `ageBand`, `format`, `activityProfile`, `trip`, and `editorialFocus`. Keep fields optional only where the fixture genuinely does not require them; do not introduce final production fields not needed by the vertical slice.

- [ ] **Step 4: Implement structured validators**

Expose:

```ts
export type ValidationIssue = {
  code: string;
  path: string;
  message: string;
  severity: 'error' | 'warning';
};

export type ValidationReport = {
  status: 'passed' | 'failed' | 'needs-revision';
  issues: ValidationIssue[];
};

export function validateGuideRequest(request: GuideRequest): ValidationReport;
export function validateApprovedItinerary(itinerary: ApprovedItinerary): ValidationReport;
export function validateGuidePlan(plan: GuidePlan): ValidationReport;
export function validateMapBrief(brief: MapBrief): ValidationReport;
```

- [ ] **Step 5: Add age-band and map invariants**

Validate Italian language, age band `6-8`, A4 format, required map labels, required stop coverage, and A/B relationship requirements. Reject malformed or missing schema versions before domain-specific checks.

- [ ] **Step 6: Run tests and commit**

```bash
npm test -- tests/unit/contracts
npm run typecheck
git add fixtures/japan src/domain src/ports/validation.ts src/validation tests/unit/contracts
git commit -m "feat: add Japan MVP contracts and fixtures"
```

Expected: all contract tests pass.

---

### Task 3: Implement job states, transitions, and application commands

**Files:**
- Create: `src/domain/states.ts`
- Create: `src/domain/guide-job.ts`
- Create: `src/application/commands/create-guide-job.ts`
- Create: `src/application/commands/confirm-itinerary.ts`
- Create: `src/application/commands/retry-guide-job.ts`
- Create: `src/application/commands/cancel-guide-job.ts`
- Create: `src/application/policies/transition-policy.ts`
- Create: `tests/unit/job/state-transitions.test.ts`
- Create: `tests/unit/job/command-idempotency.test.ts`

**Interfaces:**
- Produces: `GuideJob`, `GuideStatus`, `GuidePhase`, `transitionJob(job, event)`, and command handlers accepting `commandId`, `actorId`, `idempotencyKey`, optional `jobId`, and payload.
- Consumes: contract types and validators from Task 2.

- [ ] **Step 1: Write transition tests**

```ts
it('allows a confirmed itinerary to enter queued', () => {
  const job = jobAt('needs-itinerary-confirmation');
  const next = transitionJob(job, { type: 'itinerary.confirmed' });
  expect(next.status).toBe('queued');
});

it('rejects a ready job from returning to planning', () => {
  const job = jobAt('ready');
  expect(() => transitionJob(job, { type: 'planning.started' })).toThrow('invalid transition');
});
```

- [ ] **Step 2: Run the tests to verify failure**

```bash
npm test -- tests/unit/job/state-transitions.test.ts tests/unit/job/command-idempotency.test.ts
```

Expected: FAIL because state types and transition function do not exist.

- [ ] **Step 3: Implement state types and transition policy**

Implement the public statuses from the spec, exceptional states `needs-user-input`, `retrying`, `failed`, and `cancelled`, and a transition table that rejects illegal transitions with a classified domain error.

- [ ] **Step 4: Implement command envelopes and idempotency contracts**

Define:

```ts
export type CommandEnvelope<T> = {
  commandId: string;
  actorId: string;
  jobId?: string;
  idempotencyKey: string;
  expectedVersion?: number;
  payload: T;
};
```

Command handlers must return an existing result for a repeated idempotency key and must not apply a state transition twice.

- [ ] **Step 5: Run tests and commit**

```bash
npm test -- tests/unit/job
npm run typecheck
git add src/domain src/application/commands src/application/policies tests/unit/job
git commit -m "feat: add guide job lifecycle"
```

---

### Task 4: Implement persistence ports, artifact catalog, and storage namespace

**Files:**
- Create: `src/ports/persistence.ts`
- Create: `src/ports/storage.ts`
- Create: `src/application/services/artifact-service.ts`
- Create: `src/adapters/memory/memory-job-repository.ts`
- Create: `src/adapters/memory/memory-artifact-catalog.ts`
- Create: `src/adapters/memory/memory-blob-store.ts`
- Create: `tests/unit/artifacts/artifact-lifecycle.test.ts`
- Create: `tests/unit/artifacts/artifact-namespace.test.ts`

**Interfaces:**
- Produces:

```ts
export interface GuideJobRepository {
  create(job: GuideJob): Promise<GuideJob>;
  getById(jobId: string): Promise<GuideJob | null>;
  transition(jobId: string, event: JobEvent, expectedVersion: number): Promise<GuideJob>;
}

export interface ArtifactCatalog {
  createManifest(input: ArtifactManifestInput): Promise<ArtifactManifest>;
  getManifest(artifactId: string): Promise<ArtifactManifest | null>;
  markAvailable(artifactId: string): Promise<ArtifactManifest>;
  supersede(oldId: string, replacementId: string): Promise<void>;
}

export interface BlobStore {
  put(key: string, content: Uint8Array, contentType: string): Promise<BlobReference>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
}
```

- Consumes: `GuideJob` and artifact types from Tasks 2–3.

- [ ] **Step 1: Write artifact lifecycle tests**

```ts
it('publishes an artifact only after storage and manifest completion', async () => {
  const artifact = await service.writeArtifact({ jobId: 'job-a', kind: 'guide-plan' }, jsonBytes);
  expect(artifact.status).toBe('available');
  expect(await blobStore.get(artifact.storageKey)).toEqual(jsonBytes);
});

it('uses job and artifact IDs in every storage key', () => {
  expect(namespaceFor('production', 'owner-1', 'job-a', 'artifact-1'))
    .toBe('production/owner-1/job-a/artifact-1');
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
npm test -- tests/unit/artifacts
```

Expected: FAIL because ports and in-memory implementations do not exist.

- [ ] **Step 3: Implement immutable manifests and lifecycle**

Track `created`, `validating`, `available`, `superseded`, `failed`, `quarantined`, and `deleted`. Use unique artifact IDs and never mutate the bytes of an available artifact.

- [ ] **Step 4: Implement optimistic concurrency in the memory repository**

Reject a transition when `expectedVersion` does not match. Treat a repeated completed step or idempotency key as an already-applied result rather than creating a duplicate.

- [ ] **Step 5: Run tests and commit**

```bash
npm test -- tests/unit/artifacts
npm run typecheck
git add src/ports src/application/services/artifact-service.ts src/adapters/memory tests/unit/artifacts
git commit -m "feat: add artifact persistence ports"
```

---

### Task 5: Build the deterministic map composer

**Files:**
- Create: `src/pipeline/map-composer.ts`
- Create: `src/validation/map-validator.ts`
- Create: `tests/unit/maps/map-composer.test.ts`
- Create: `tests/fixtures/maps/expected-japan-a.svg`
- Create: `tests/fixtures/maps/expected-japan-b.svg`

**Interfaces:**
- Produces:

```ts
export type MapCompositionResult = {
  svg: string;
  labels: string[];
  markers: string[];
  relationships: string[];
  width: number;
  height: number;
};

export function composeMap(brief: MapBrief, decorationAssets: AssetReference[]): MapCompositionResult;
```

- Consumes: `MapBrief`, `AssetReference`, and `validateMapBrief` from Task 2.

- [ ] **Step 1: Write A/B map tests**

```ts
it('includes Japan A labels and Tokyo-to-Kyoto journey', () => {
  const result = composeMap(japanAMapBrief, []);
  expect(result.labels).toEqual(['Japan', 'Tokyo', 'Kyoto']);
  expect(result.relationships).toContain('Tokyo->Kyoto:journey');
  expect(result.svg).toContain('Tokyo');
  expect(result.svg).toContain('Kyoto');
});

it('does not leak Japan A labels into Japan B', () => {
  const result = composeMap(japanBMapBrief, []);
  expect(result.labels).toEqual(['Kyoto', 'Arashiyama', 'Nara']);
  expect(result.svg).not.toContain('Tokyo');
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
npm test -- tests/unit/maps/map-composer.test.ts
```

Expected: FAIL because the composer does not exist.

- [ ] **Step 3: Implement deterministic SVG composition**

Generate valid SVG using the validated labels, marker IDs, relative positions, relationships, legend, and fixed printable dimensions. Escape labels before embedding them. Keep navigation disclaimers outside semantic map data and expose `navigationUse: false` in the brief validation.

- [ ] **Step 4: Add repeatability and invalid-input tests**

Call `composeMap` twice with the same brief and assert identical SVG output. Assert invalid missing labels and relationships are rejected before composition.

- [ ] **Step 5: Run tests and commit**

```bash
npm test -- tests/unit/maps
npm run typecheck
git add src/pipeline/map-composer.ts src/validation/map-validator.ts tests/unit/maps tests/fixtures/maps
git commit -m "feat: add deterministic Japan map composer"
```

---

### Task 6: Build rendering and PDF validation behind adapters

**Files:**
- Create: `src/pipeline/render-pipeline.ts`
- Create: `src/adapters/providers/fake-renderer.ts`
- Create: `src/adapters/sandbox/sandbox-executor.ts`
- Create: `src/validation/pdf-validator.ts`
- Create: `tests/unit/render/render-pipeline.test.ts`
- Create: `tests/integration/render/pdf-renderer.test.ts`
- Create: `catalog/brand/brand-manifest.json`
- Create: `catalog/activities/age-6-8-standard.json`
- Create: `catalog/editorial/age-6-8-rules.md`

**Interfaces:**
- Produces:

```ts
export interface GuideRenderer {
  render(input: RenderableGuide): Promise<RenderedDocument>;
}

export interface DocumentInspector {
  inspect(document: RenderedDocument): Promise<ValidationReport>;
}
```

- Consumes: `RenderableGuide`, `MapCompositionResult`, asset references, and sandbox policy.

- [ ] **Step 1: Write renderer contract tests**

```ts
it('renders a structured guide without accepting a prompt', async () => {
  const result = await renderer.render(renderableJapanA);
  expect(result.pdfArtifact.kind).toBe('pdf');
  expect(result.pageCount).toBeGreaterThan(0);
});

it('reports overflow as a structured validation issue', async () => {
  const report = await inspector.inspect(overflowDocument);
  expect(report.status).toBe('needs-revision');
  expect(report.issues).toContainEqual(expect.objectContaining({ code: 'page-overflow' }));
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
npm test -- tests/unit/render tests/integration/render
```

Expected: FAIL because renderer and inspector adapters do not exist.

- [ ] **Step 3: Implement a fixture renderer first**

Render structured modules, maps, and asset references using the selected document format. Keep the implementation behind `GuideRenderer`; do not expose renderer-specific types in `src/domain`.

- [ ] **Step 4: Implement sandbox execution and PDF inspection**

Enforce timeout, output-size, filesystem, and cleanup policies. Inspect PDF dimensions, page count, integrity, and declared asset references. Return structured issues rather than throwing for expected validation failures.

- [ ] **Step 5: Render both Japan fixtures and commit**

```bash
npm test -- tests/unit/render tests/integration/render
npm run typecheck
git add src/pipeline/render-pipeline.ts src/adapters/providers/fake-renderer.ts src/adapters/sandbox src/validation/pdf-validator.ts catalog tests/unit/render tests/integration/render
git commit -m "feat: add structured PDF rendering and validation"
```

---

### Task 7: Implement on-demand asset resolution and validation

**Files:**
- Create: `src/pipeline/asset-pipeline.ts`
- Create: `src/adapters/memory/memory-asset-catalog.ts`
- Create: `src/adapters/providers/fake-asset-generator.ts`
- Create: `src/validation/asset-validator.ts`
- Create: `tests/unit/assets/asset-pipeline.test.ts`
- Create: `tests/integration/assets/asset-generation.test.ts`

**Interfaces:**
- Produces:

```ts
export interface AssetCatalog {
  findCompatible(requirement: AssetRequirement): Promise<AssetReference | null>;
}

export interface AssetGenerator {
  generate(requirement: AssetRequirement): Promise<GeneratedAsset>;
}

export async function resolveAssets(
  requirements: AssetRequirement[],
  dependencies: AssetPipelineDependencies,
): Promise<AssetManifest>;
```

- Consumes: `AssetRequirement` from `GuidePlan`, `AssetCatalog`, `AssetGenerator`, `AssetInspector`, `ArtifactService`, and brand resources from Task 6.

- [ ] **Step 1: Write resolver tests**

```ts
it('reuses a compatible brand asset without generation', async () => {
  const result = await resolveAssets([kikoRequirement], dependenciesWith(kikoAsset));
  expect(result.generatedReferences).toEqual([]);
  expect(generator.generate).not.toHaveBeenCalled();
});

it('generates and validates a missing destination asset', async () => {
  const result = await resolveAssets([naraDeerRequirement], dependenciesWithoutAssets);
  expect(result.generatedReferences).toHaveLength(1);
  expect(result.validationStatus).toBe('passed');
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
npm test -- tests/unit/assets tests/integration/assets
```

Expected: FAIL because the asset pipeline and fake generator do not exist.

- [ ] **Step 3: Implement resolution before generation**

Search by semantic subject, style version, output kind, print constraints, age band, and compatibility metadata. Reuse only compatible assets.

- [ ] **Step 4: Implement on-demand generation and inspection**

Generate missing assets as immutable job artifacts. Inspect format, dimensions, resolution, color/alpha behavior, file size, and content metadata. Keep style/meaning validation behind a port so manual calibration or a model-based evaluator can be swapped later.

- [ ] **Step 5: Add Japan A/B asset requirements and commit**

```bash
npm test -- tests/unit/assets tests/integration/assets
npm run typecheck
git add src/pipeline/asset-pipeline.ts src/adapters/memory/memory-asset-catalog.ts src/adapters/providers/fake-asset-generator.ts src/validation/asset-validator.ts tests/unit/assets tests/integration/assets
git commit -m "feat: add on-demand asset pipeline"
```

---

### Task 8: Add application event projections and the Next.js job shell

**Files:**
- Create: `src/application/services/job-event-service.ts`
- Create: `src/application/queries/get-guide-job.ts`
- Create: `src/application/queries/get-guide-events.ts`
- Create: `src/adapters/memory/memory-event-publisher.ts`
- Create: `app/page.tsx`
- Create: `app/guides/[jobId]/page.tsx`
- Create: `app/api/guides/route.ts`
- Create: `app/api/guides/[jobId]/route.ts`
- Create: `app/api/guides/[jobId]/events/route.ts`
- Create: `tests/unit/events/public-event-projection.test.ts`
- Create: `tests/integration/web/job-routes.test.ts`

**Interfaces:**
- Produces:

```ts
export type GuideEvent = {
  eventId: string;
  jobId: string;
  sequence: number;
  type: string;
  publicStatus: GuideStatus;
  phase: GuidePhase;
  progress?: number;
  requiresAction?: boolean;
  payload?: Record<string, unknown>;
};
```

- Consumes: application commands, `GuideJobRepository`, event publisher, and artifact service from Tasks 3–4.

- [ ] **Step 1: Write projection tests**

```ts
it('does not expose prompts or provider payloads in public events', () => {
  const event = toPublicGuideEvent(internalStepResult);
  expect(event.payload).not.toHaveProperty('prompt');
  expect(event.payload).not.toHaveProperty('rawProviderResponse');
});

it('assigns increasing sequence numbers per job', async () => {
  const first = await events.publish(statusChanged('job-a'));
  const second = await events.publish(statusChanged('job-a'));
  expect(second.sequence).toBe(first.sequence + 1);
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
npm test -- tests/unit/events tests/integration/web
```

Expected: FAIL because projections and routes do not exist.

- [ ] **Step 3: Implement public event projection and replay**

Persist compact, sequenced events. Support replay from a client-provided sequence so reconnecting clients can recover without trusting event order from a raw runtime stream.

- [ ] **Step 4: Implement the minimal Next.js shell**

Add a configuration form for destination, stops, age band, language, format, and activity profile. Add a job page that displays public state and a confirmation action. Use application APIs, not direct provider calls.

- [ ] **Step 5: Run tests and commit**

```bash
npm test -- tests/unit/events tests/integration/web
npm run typecheck
git add src/application/services/job-event-service.ts src/application/queries app tests/unit/events tests/integration/web
git commit -m "feat: add job events and Next.js shell"
```

---

### Task 9: Connect the durable eve generation workflow

**Files:**
- Create: `src/adapters/eve/generation-orchestrator.ts`
- Create: `src/adapters/eve/generation-workflow.ts`
- Create: `src/adapters/eve/event-bridge.ts`
- Create: `src/pipeline/workflow-steps.ts`
- Create: `tests/integration/eve/generation-workflow.test.ts`

**Interfaces:**
- Produces:

```ts
export interface GenerationOrchestrator {
  startGeneration(input: { jobId: string }): Promise<{ sessionId: string; runId: string }>;
  resumeGeneration(input: { jobId: string; action: UserAction }): Promise<void>;
  cancelGeneration(jobId: string): Promise<void>;
}
```

- Consumes: eve APIs verified in Task 1; job/artifact services; map, asset, renderer, and validator pipelines from Tasks 5–7; public event service from Task 8.

- [ ] **Step 1: Write workflow integration tests**

```ts
it('runs Japan A through artifact-referenced workflow steps', async () => {
  const result = await runGeneration({ jobId: 'job-a' });
  expect(result.status).toBe('ready');
  expect(result.artifacts.map((artifact) => artifact.kind)).toEqual(
    expect.arrayContaining(['guide-plan', 'map', 'pdf', 'validation-report']),
  );
});

it('pauses for itinerary confirmation and resumes from the wait', async () => {
  const paused = await runUntilUserInput({ jobId: 'job-b' });
  expect(paused.status).toBe('needs-itinerary-confirmation');
  await orchestrator.resumeGeneration({ jobId: 'job-b', action: approveItinerary });
  expect((await jobs.getById('job-b'))?.status).toBe('ready');
});
```

- [ ] **Step 2: Run the tests to verify failure**

```bash
npm test -- tests/integration/eve/generation-workflow.test.ts
```

Expected: FAIL because the real orchestration adapter and workflow steps do not exist.

- [ ] **Step 3: Implement artifact-referenced workflow steps**

Implement steps for normalization, confirmation, planning, research, composition, asset resolution, map composition, rendering, validation, bounded repair, and publish. Pass artifact IDs between steps; never put binary images or PDFs directly in workflow state.

- [ ] **Step 4: Bridge runtime events to public application events**

Translate eve step progress, waits, success, and failure into sequenced `GuideEvent` values. Store eve session and run IDs on `GuideJob` and keep application authorization independent of the runtime session.

- [ ] **Step 5: Run integration tests and commit**

```bash
npm test -- tests/integration/eve
npm run typecheck
git add src/adapters/eve src/pipeline/workflow-steps.ts tests/integration/eve
git commit -m "feat: connect durable eve guide workflow"
```

---

### Task 10: Replace controlled fakes with real planner, composer, research, and asset adapters

**Files:**
- Create: `src/adapters/providers/model-runtime.ts`
- Create: `src/adapters/providers/research-provider.ts`
- Create: `src/adapters/providers/image-provider.ts`
- Create: `src/application/services/planning-service.ts`
- Create: `src/application/services/content-service.ts`
- Create: `src/application/services/research-service.ts`
- Create: `tests/integration/providers/structured-output.test.ts`
- Create: `tests/integration/providers/research-grounding.test.ts`
- Create: `tests/integration/providers/image-output.test.ts`

**Interfaces:**
- Produces structured services:

```ts
export interface GuidePlanner {
  createPlan(input: { itinerary: ApprovedItinerary; rules: EditorialRules }): Promise<GuidePlan>;
}

export interface ContentComposer {
  compose(input: { plan: GuidePlan; research: ResearchBundle }): Promise<ContentModule[]>;
}

export interface ResearchProvider {
  resolvePlace(input: PlaceInput): Promise<ResearchResult>;
}
```

- Consumes: the provider APIs selected after Task 1 runtime and cost spikes; all output validators from Task 2.

- [ ] **Step 1: Measure a representative fixture before selecting providers**

Run Japan A and Japan B with the candidate model/research/image providers. Record phase duration, calls, tokens or usage, asset generation time, output sizes, failure rate, and estimated cost in `docs/superpowers/notes/mvp-cost-latency.md`.

- [ ] **Step 2: Write structured-output tests against fakes and provider adapters**

Assert that invalid model output is rejected and retried only within policy, that research results include source references and warnings, and that image output passes technical inspection before manifest inclusion.

- [ ] **Step 3: Implement planner and composer adapters**

Use the provider’s structured-output mechanism verified in Task 1. Prompt agents with approved itinerary and editorial rules, not arbitrary user instructions. Validate every result before persisting it.

- [ ] **Step 4: Implement research and image adapters**

Keep credentials in environment/connection configuration. Propagate timeouts, provider request IDs, and idempotency metadata where supported. Classify provider errors without exposing raw responses to the frontend.

- [ ] **Step 5: Run integration tests and commit**

```bash
npm test -- tests/integration/providers
npm run typecheck
git add src/adapters/providers src/application/services tests/integration/providers docs/superpowers/notes/mvp-cost-latency.md
git commit -m "feat: connect structured content and asset providers"
```

---

### Task 11: Add bounded repair, dependency invalidation, and partial regeneration

**Files:**
- Create: `src/application/services/repair-service.ts`
- Create: `src/application/services/dependency-service.ts`
- Create: `src/validation/repair-policy.ts`
- Create: `tests/unit/repair/repair-policy.test.ts`
- Create: `tests/integration/repair/partial-regeneration.test.ts`

**Interfaces:**
- Produces:

```ts
export type RepairPlan = {
  affectedArtifactIds: string[];
  action: 'regenerate-module' | 'regenerate-asset' | 'rerender';
  reasonCodes: string[];
  attempt: number;
};

export function createRepairPlan(report: ValidationReport, context: RepairContext): RepairPlan;
export function invalidateDependents(changedArtifactId: string): string[];
```

- Consumes: artifact dependency graph, `ValidationReport`, workflow step registry, and bounded policy.

- [ ] **Step 1: Write repair and dependency tests**

```ts
it('regenerates an overflowed module without rebuilding an unrelated guide', () => {
  const plan = createRepairPlan(overflowReport, contextForJapanB);
  expect(plan.action).toBe('regenerate-module');
  expect(plan.affectedArtifactIds).toEqual(['content-b']);
  expect(plan.affectedArtifactIds).not.toContain('content-a');
});

it('invalidates map and content after an itinerary stop changes', () => {
  expect(invalidateDependents('approved-itinerary-b')).toEqual(
    expect.arrayContaining(['guide-plan-b', 'map-brief-b', 'content-b']),
  );
});
```

- [ ] **Step 2: Implement bounded policy**

Stop repair after configured attempt, elapsed-time, or budget limits. Classify exhausted repairs as `validation-exhausted`; do not retry deterministic invalid input indefinitely.

- [ ] **Step 3: Integrate affected-module rerendering**

Update only dependent artifact references, create new immutable outputs, and leave Japan A untouched when repairing Japan B.

- [ ] **Step 4: Run tests and commit**

```bash
npm test -- tests/unit/repair tests/integration/repair
npm run typecheck
git add src/application/services/repair-service.ts src/application/services/dependency-service.ts src/validation/repair-policy.ts tests/unit/repair tests/integration/repair
git commit -m "feat: add bounded repair and partial regeneration"
```

---

### Task 12: Add authentication, authorization, quotas, and concurrency controls

**Files:**
- Create: `src/application/policies/authorization-policy.ts`
- Create: `src/application/policies/usage-policy.ts`
- Create: `src/application/services/download-service.ts`
- Create: `src/adapters/auth/identity-provider.ts`
- Create: `src/adapters/storage/protected-download.ts`
- Create: `tests/unit/security/authorization.test.ts`
- Create: `tests/integration/concurrency/job-isolation.test.ts`
- Create: `tests/integration/security/protected-download.test.ts`

**Interfaces:**
- Produces:

```ts
export interface AuthorizationPolicy {
  canReadJob(actorId: string, job: GuideJob): boolean;
  canModifyJob(actorId: string, job: GuideJob): boolean;
  canDownloadArtifact(actorId: string, job: GuideJob, artifact: ArtifactManifest): boolean;
}

export interface UsagePolicy {
  canStartJob(actorId: string): Promise<boolean>;
  canRetry(jobId: string, stepKey: string): Promise<boolean>;
}
```

- Consumes: job repository, artifact catalog, identity provider, and storage adapter.

- [ ] **Step 1: Write authorization and isolation tests**

```ts
it('rejects an actor reading another actor’s job', () => {
  expect(policy.canReadJob('user-b', jobOwnedBy('user-a'))).toBe(false);
});

it('keeps Japan A and B artifacts isolated under concurrent execution', async () => {
  const results = await Promise.all([runGenerationFor('job-a'), runGenerationFor('job-b')]);
  expect(results[0].artifactIds).not.toEqual(expect.arrayContaining(results[1].artifactIds));
});
```

- [ ] **Step 2: Implement ownership and optimistic concurrency**

Check actor ownership in every command/query/download path. Require expected job versions for transitions and make repeated transitions idempotent.

- [ ] **Step 3: Implement quotas and limits**

Add global and per-user active-job limits, creation rate limits, maximum retries, total job timeout, and cost reservation hooks. Return a classified application error when a limit blocks work.

- [ ] **Step 4: Implement protected downloads**

Verify job ownership and readiness before issuing a short-lived protected storage reference. Never derive or accept arbitrary storage keys from the client.

- [ ] **Step 5: Run tests and commit**

```bash
npm test -- tests/unit/security tests/integration/security tests/integration/concurrency
npm run typecheck
git add src/application/policies src/application/services/download-service.ts src/adapters/auth src/adapters/storage/protected-download.ts tests/unit/security tests/integration/security tests/integration/concurrency
git commit -m "feat: add authorization and concurrency controls"
```

---

### Task 13: Add observability, privacy controls, cleanup, and deployment configuration

**Files:**
- Create: `src/observability/correlation.ts`
- Create: `src/observability/metrics.ts`
- Create: `src/observability/redaction.ts`
- Create: `src/maintenance/cleanup-unreferenced-artifacts.ts`
- Create: `tests/unit/observability/redaction.test.ts`
- Create: `tests/integration/maintenance/cleanup.test.ts`
- Create: `vercel.json` only if required by verified deployment configuration
- Create: `docs/operations/mvp-runbook.md`
- Modify: `.env.example`

**Interfaces:**
- Produces:

```ts
export function createCorrelationContext(input: { requestId?: string; jobId?: string }): CorrelationContext;
export function redactForPublicEvent(value: unknown): unknown;
export async function cleanupUnreferencedArtifacts(now: Date): Promise<CleanupReport>;
```

- Consumes: job events, artifact catalog, blob store, verified Vercel/eve deployment configuration.

- [ ] **Step 1: Write redaction and cleanup tests**

```ts
it('removes prompts, credentials, and raw provider payloads from public diagnostics', () => {
  expect(redactForPublicEvent({ prompt: 'secret', apiKey: 'secret', status: 'ok' }))
    .toEqual({ status: 'ok' });
});

it('deletes only unreferenced expired objects', async () => {
  const report = await cleanupUnreferencedArtifacts(fixedNow);
  expect(report.deleted).toEqual(['orphan-expired-1']);
  expect(report.deleted).not.toContain('referenced-pdf');
});
```

- [ ] **Step 2: Implement correlation and metrics**

Record job, session, step, artifact, provider, duration, attempts, output size, and usage references. Keep child data and raw prompts out of public events and external telemetry unless an explicit privacy review permits them.

- [ ] **Step 3: Implement safe cleanup**

Require no active job reference, expiration, and a recheck before deletion. Make cleanup paginated and idempotent.

- [ ] **Step 4: Deploy a staging slice to Vercel**

Use the verified eve deployment instructions from Task 1. Configure environment variables and connections without committing values. Test workflow start, durable wait, resume, sandbox render, event streaming, and protected download in staging.

- [ ] **Step 5: Document operational checks and commit**

```bash
npm test -- tests/unit/observability tests/integration/maintenance
npm run build
npm run typecheck
git add src/observability src/maintenance tests/unit/observability tests/integration/maintenance .env.example docs/operations
[ -f vercel.json ] && git add vercel.json
git commit -m "chore: add MVP operations and deployment controls"
```

---

### Task 14: Run the complete Japan A/B acceptance suite

**Files:**
- Create: `tests/e2e/japan-mvp.acceptance.test.ts`
- Create: `docs/operations/mvp-acceptance-report.md`
- Modify: `docs/superpowers/specs/2026-08-21-kiko-travel-books-mvp-architecture.md` only for verified implementation deviations

**Interfaces:**
- Consumes: all implemented application, workflow, provider, storage, rendering, authorization, and observability boundaries.
- Produces: a reproducible acceptance report containing pass/fail results, durations, costs where available, artifact IDs, and known limitations.

- [ ] **Step 1: Write the full acceptance scenarios**

Cover:

```text
create Japan A
confirm itinerary
produce GuidePlan and PDF
create Japan B concurrently
verify A/B map and content differences
force one controlled retry
force one bounded overflow repair
reconnect and replay events
verify protected downloads
verify cross-user access is rejected
restart or redeploy and resume one active workflow
```

- [ ] **Step 2: Run the suite against local infrastructure**

```bash
npm test -- tests/e2e/japan-mvp.acceptance.test.ts
```

Expected: every scenario passes with no cross-job contamination and no unclassified failure.

- [ ] **Step 3: Run the same suite against the Vercel staging deployment**

Record the deployed eve version, workflow behavior, sandbox behavior, event delivery, PDF artifact references, elapsed time, and estimated cost. Do not treat the local run as proof of deployment behavior.

- [ ] **Step 4: Write the acceptance report**

Include the exact fixture versions, contract versions, catalog versions, renderer version, provider identifiers, test date, results, known limitations, and follow-up work. Exclude secrets, raw prompts, and unnecessary child data.

- [ ] **Step 5: Commit the acceptance evidence**

```bash
git add tests/e2e/japan-mvp.acceptance.test.ts docs/operations/mvp-acceptance-report.md
git commit -m "test: verify Japan MVP acceptance suite"
```

---

## Spec coverage self-review

- Macro-components and boundaries: Tasks 1, 3, 8, and 9.
- eve durable orchestration, waits, typed tools, and deployment verification: Tasks 1 and 9.
- `GuidePlan` and structured contracts: Task 2.
- Job states, application state versus eve state, and idempotency: Tasks 3, 4, and 9.
- Database metadata, object storage, artifact lifecycle, and cleanup: Tasks 4 and 13.
- On-demand assets and small pre-approved brand catalog: Task 7.
- Deterministic map semantics: Task 5.
- Replaceable rendering and sandbox validation: Task 6.
- Japan A/B fixtures and differential acceptance: Tasks 2, 5, 7, and 14.
- Partial regeneration and repair: Task 11.
- Multiuser authorization and concurrency: Task 12.
- Observability, privacy, cost, and Vercel deployment: Tasks 10, 13, and 14.
- Out-of-scope features and open provider decisions: Global Constraints, Tasks 1, 10, and 13.

No task freezes the complete `GuidePlan` schema or assumes that destination-specific assets exist before generation.
