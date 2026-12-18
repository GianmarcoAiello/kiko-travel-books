# Kiko Travel Books — MVP technical architecture

**Status:** Draft for approval  
**Date:** 2026-08-21  
**Scope:** MVP implementation architecture  
**Primary test cases:** Japan A and Japan B, age band 6–8

## 1. Purpose and scope

This specification defines the technical architecture and implementation boundary for the first Kiko Travel Books MVP.

The MVP generates printable travel guides for children from a validated travel configuration. It uses eve as the agent runtime and workflow orchestrator, Next.js as the web application, durable application jobs for isolation and authorization, structured artifacts as phase boundaries, on-demand generation for destination-specific assets, deterministic composition for map semantics, and a replaceable PDF renderer.

This document fixes architectural boundaries and delivery order. It does **not** fix the complete `GuidePlan` field set, the final AI model, the research provider, the image provider, the database vendor, the object-storage vendor, or the final PDF engine. Those choices remain behind interfaces and are selected through implementation spikes.

## 2. Product and MVP boundary

Kiko Travel Books is a children’s illustrated travel guide, not a diary, navigation application, generic chatbot, or mandatory print-on-demand service.

The MVP supports:

- one initial language: Italian;
- one initial editorial band: 6–8 years;
- one initial print format: A4, portrait;
- personalized test-case guides for Japan;
- a standard activity profile;
- an illustrated, non-navigational map in every guide;
- modular content and activities;
- destination-specific assets generated during the workflow;
- a validated PDF as the primary deliverable;
- multiple users and concurrent generation jobs;
- resumable, observable generation jobs.

The MVP excludes:

- all age bands at launch;
- multiple languages;
- audio guides;
- travel-memory features;
- page-by-page editing;
- free-form prompts for every page;
- automatic printing or fulfillment;
- real navigation;
- persistent sub-agent sessions unless an implementation spike identifies a required use case;
- a separate external queue unless the Vercel/eve runtime requires one for the measured load.

The product may later add these capabilities without changing the core job, artifact, contract, and adapter boundaries.

## 3. Architectural principles

1. **Use `GuidePlan` as the canonical editorial contract.** The PDF is an output, not the source of truth.
2. **Treat one generation as one isolated `GuideJob`.** A job is the unit of ownership, authorization, idempotency, observability, and artifact namespace.
3. **Use eve for durable orchestration.** eve coordinates workflow steps, waits, resumption, tool calls, sub-agents, and runtime events.
4. **Keep application state separate from eve state.** eve workflow state is not the product database.
5. **Give creative decisions to agents and constraints to deterministic code.** Models may propose plans, content, and asset requirements; code validates schemas, coverage, map semantics, print constraints, and retry limits.
6. **Persist phase outputs as versioned artifacts.** A retry must be able to reuse accepted work and regenerate only dependent outputs.
7. **Generate destination-specific assets on demand.** Only brand and structural assets are pre-approved initially; destination assets are resolved from a cache/catalog or generated during the job.
8. **Keep semantic map structure deterministic.** Labels, markers, relationships, numbering, and layout are composed from validated data; generated imagery may decorate the map but does not control its semantics.
9. **Keep providers behind ports and adapters.** The application core must not import eve, provider SDKs, storage SDKs, or renderer-specific APIs.
10. **Measure before optimizing.** Latency, cost, retry rate, and concurrency limits are measured with representative Japan guides before fixing product promises.

## 4. System context

```text
┌──────────────────────────┐
│ Next.js web application  │
│ configuration, progress, │
│ confirmation, download   │
└────────────┬─────────────┘
             │ application commands/events
             ▼
┌──────────────────────────┐
│ Application core         │
│ jobs, ownership, state,  │
│ idempotency, policies    │
└──────┬──────────┬────────┘
       │          │
       │          ▼
       │   ┌───────────────┐
       │   │ Database      │
       │   │ job metadata  │
       │   └───────────────┘
       ▼
┌──────────────────────────┐
│ eve orchestration        │
│ durable session/workflow │
│ steps, waits, events     │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ Typed tools and agents   │
│ planning, research,      │
│ content, asset requests  │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ Artifact and production  │
│ map composer, asset      │
│ pipeline, renderer,     │
│ validators, sandbox      │
└───────┬──────────┬───────┘
        │          │
        ▼          ▼
┌──────────────┐ ┌──────────────┐
│ Object       │ │ Final PDF    │
│ storage      │ │ authorized   │
│ artifacts    │ │ download     │
└──────────────┘ └──────────────┘
```

## 5. Macro-components and boundaries

### 5.1 Next.js web application

The web application owns:

- guide configuration;
- itinerary review and confirmation;
- public job progress;
- user questions and approvals;
- authorized PDF download initiation.

The web application does not own:

- agent prompts;
- workflow orchestration;
- `GuidePlan` generation;
- PDF rendering;
- provider credentials;
- direct object-storage key construction.

The frontend consumes application commands, queries, and events. It does not consume raw eve objects, model traces, or raw provider payloads.

### 5.2 Application core

The application core owns:

- `GuideJob` lifecycle;
- identity, ownership, and authorization;
- allowed state transitions;
- optimistic concurrency;
- command idempotency;
- artifact references;
- public state projections;
- usage and retry policies;
- application event publication.

The application core does not make creative editorial decisions and does not call provider SDKs directly.

### 5.3 eve orchestration layer

The eve layer owns:

- durable generation workflow execution;
- workflow steps and checkpoints;
- resumable waits for user input;
- typed tool and sub-agent coordination;
- runtime progress and execution events;
- workflow retry behavior within application policy.

The eve layer receives `jobId` and artifact references. It must not be the only copy of ownership, authorization, or product state, and it must not carry large binary payloads as workflow state.

### 5.4 Contract layer

The contract layer defines versioned structured artifacts exchanged between phases:

- `GuideRequest`;
- `NormalizedItinerary`;
- `ApprovedItinerary`;
- `GuidePlan`;
- `ResearchBundle`;
- `ContentModule`;
- `AssetRequirement`;
- `AssetManifest`;
- `MapBrief`;
- `RenderableGuide`;
- `RenderedDocument`;
- `ValidationReport`.

Each contract has a schema version, an identifier, dependency references, and validation rules. Binary data is referenced by artifact ID rather than embedded in contracts.

### 5.5 Editorial and agent layer

Agents may perform interpretation, research selection, editorial planning, writing, activity selection, and asset requirement planning.

Deterministic tools perform schema validation, coverage checks, map composition, asset inspection, document construction, PDF inspection, and state transitions.

The initial implementation may use one orchestrator plus a small number of one-shot specialists. It must not create a separate persistent agent for every editorial responsibility without a measured need.

### 5.6 Asset and map layer

The asset layer resolves reusable assets or generates missing destination-specific assets during the job. It validates assets before adding them to the job manifest.

The map layer accepts a validated `MapBrief`. It deterministically composes labels, markers, relationships, numbering, legend, and printable SVG structure. Generated illustrations may be added as decoration but cannot define map semantics.

### 5.7 Rendering and quality layer

The renderer converts a `RenderableGuide` into a PDF in an isolated sandbox. It does not interpret prompts or make editorial decisions.

Deterministic validators check schema, content coverage, activity requirements, asset references, page limits, print dimensions, overflow, PDF integrity, and technical asset constraints. A bounded repair loop may regenerate affected modules, but it must enforce attempt, time, and cost limits.

### 5.8 Persistence and storage layer

The database stores product metadata and references. Object storage stores structured documents and files. Catalogs store versioned reusable brand, style, activity, layout, and promoted asset resources.

## 6. Ports and adapters

The application core depends on internal ports. Infrastructure implements those ports.

```text
Presentation → Application → Domain/contracts
Infrastructure adapters → Application/domain ports
```

Core ports include:

```text
GenerationOrchestrator
GuideJobRepository
GuideJobEventPublisher
ArtifactCatalog
BlobStore
ContractValidator
ResearchProvider
GuidePlanner
ContentComposer
ActivitySelector
AssetCatalog
AssetGenerator
AssetInspector
MapComposer
GuideRenderer
DocumentInspector
SandboxExecutor
IdentityProvider
AuthorizationPolicy
UsagePolicy
```

The eve implementation is an adapter behind `GenerationOrchestrator`. The database implementation is behind `GuideJobRepository` and `ArtifactCatalog`. The object-storage implementation is behind `BlobStore`. The selected AI, research, image, and PDF providers are adapters.

The first release needs one implementation per required port, but tests must provide fakes for orchestration, storage, planning, content composition, asset generation, rendering, and event publication.

## 7. End-to-end data flow

```text
GuideRequest
    ↓
GuideJob
    ↓
NormalizedItinerary
    ↓
ApprovedItinerary
    ↓
GuidePlan
    ↓
ResearchBundle + ContentModules
    ↓
AssetRequirements
    ↓
Resolved or Generated Assets + AssetManifest
    ↓
MapBrief + Deterministic MapArtifact
    ↓
RenderableGuide
    ↓
RenderedDocument
    ↓
ValidationReport
    ↓
Published PDF
```

Every phase writes a validated artifact reference before the next phase uses the result. A phase may reuse a compatible existing artifact when its dependency versions and input hash match.

### 7.1 Job creation

The application receives a `CreateGuideJob` command, authenticates the actor, validates the request, creates a job, persists the input artifact, and starts or links an eve session. The initial HTTP request returns the job reference and public state without waiting for PDF generation.

### 7.2 Itinerary normalization and confirmation

The normalizer resolves destination and stop names, removes accidental duplicates, assigns internal references, and reports ambiguity. If the itinerary requires a user decision, the workflow enters a durable wait. User edits create a new `ApprovedItinerary` version rather than silently overwriting the previous version.

### 7.3 Planning and composition

The planner creates a `GuidePlan` from the approved itinerary and product rules. A validator accepts the plan before research or composition proceeds. Content agents fill modules selected by the plan; they do not decide renderer layout or map semantics.

### 7.4 Asset generation

The plan produces structured asset requirements. The resolver checks the brand catalog and reusable asset cache. Missing assets are generated on demand, stored as immutable artifacts, inspected, and added to the manifest only after validation.

### 7.5 Rendering and validation

The renderer consumes the plan, content modules, map artifacts, asset manifest, and layout profile. It produces a PDF and technical metadata. Validators produce a `ValidationReport`. A repair step may regenerate only affected content or layout dependencies before a bounded rerender.

## 8. Application and workflow states

The application exposes a stable public state machine:

```text
draft
  → normalizing
  → needs-itinerary-confirmation
  → queued
  → planning
  → researching
  → composing
  → generating-assets
  → composing-map
  → rendering
  → validating
  → needs-revision
  → ready
```

Terminal and exceptional states are:

```text
failed
cancelled
needs-user-input
retrying
```

The public UI may group technical phases into fewer labels, but the database keeps the technical phase and step history.

Eve workflow state and application state are correlated but separate:

```text
eve session/workflow state
≠
GuideJob state
```

A completed step must update the application state through an idempotent operation keyed by `jobId`, `stepKey`, input version, and attempt. Replaying the same completion must not create a duplicate artifact or advance the job twice.

## 9. Persistence model

### 9.1 Database

The MVP database contains at least:

```text
guide_jobs
├── id
├── ownerId
├── type
├── publicStatus
├── technicalPhase
├── currentVersion
├── currentGuidePlanArtifactId
├── eveSessionId
├── eveWorkflowRunId
├── idempotencyKey
├── failureCode
├── createdAt
├── updatedAt
└── completedAt

job_step_runs
artifacts
artifact_dependencies
guide_job_events
```

The database stores queryable metadata, ownership, lifecycle state, artifact manifests, dependency references, and compact public event payloads. It does not store PDFs or large image payloads as the primary representation.

### 9.2 Object storage

Object storage contains:

- input and approved itinerary documents;
- `GuidePlan` JSON;
- research bundles;
- content modules;
- asset requirements and manifests;
- generated images;
- composed map SVGs;
- renderable document sources;
- PDF attempts and final PDFs;
- validation reports;
- selected technical diagnostics subject to privacy and retention rules.

Objects use an isolated namespace containing environment, owner or tenant, `jobId`, and `artifactId`. Generated job artifacts are immutable. Revisions create new artifact IDs and mark previous artifacts as superseded.

### 9.3 Artifact lifecycle

```text
created
  → validating
  → available
  → superseded
```

Error and cleanup states are:

```text
failed
quarantined
deleted
```

A PDF is downloadable only when its artifact is `available`, its job is `ready`, and the authorization check succeeds.

### 9.4 Consistency sequence

```text
produce content
  → write object with unique key
  → calculate checksum and metadata
  → register manifest transactionally
  → link artifact to step/job
  → publish application event
```

Unreferenced uploads are cleaned up by an idempotent maintenance process. A failed manifest registration must not mark the job step complete.

## 10. Asset architecture

The MVP separates stable brand resources from generated destination resources.

### 10.1 Pre-approved resources

The initial catalog contains only reusable structural and brand elements:

- Kiko artwork;
- logo and typography;
- palette;
- map markers and legend;
- activity frames and layout components;
- editorial rules for age band 6–8;
- safe fallback decorations.

It does not need to contain every monument, city, animal, or landscape.

### 10.2 On-demand resources

The workflow may generate:

- Tokyo urban scenes;
- travel and shinkansen illustrations;
- Kyoto temples and torii;
- Arashiyama bamboo, bridge, and river scenes;
- Nara deer and park scenes;
- destination-specific coloring pages;
- activity illustrations and thematic decorations.

### 10.3 Asset flow

```text
GuidePlan
  → AssetRequirements
  → resolve compatible catalog/cache asset
      ├── found → inspect and reuse
      └── missing → generate on demand
                         → inspect
                         → validate style/meaning
                         → store
  → AssetManifest
```

The generated asset is a job artifact first. It may later be promoted to a reusable catalog entry through a separate review state:

```text
generated → technically-valid → style-reviewed → reusable
```

Asset deduplication across concurrent jobs is not an MVP prerequisite. The first implementation may generate equivalent assets independently; a later cache or lock can be added behind the same ports.

## 11. Map architecture

Maps use a hybrid model:

```text
agent/editorial decision → validated MapBrief
MapBrief → deterministic SVG composition
optional generated illustrations → SVG decoration
```

The deterministic compositor controls labels, markers, relative relationships, numbering, legend, printable dimensions, and idempotent output. It does not expose real navigation or unverified travel times.

## 12. Japan A and Japan B test fixtures

Both fixtures use:

```text
collection: kiko-travel-books
language: it
ageBand: 6–8
format: A4 portrait
activityProfile: standard
tripDuration: 3 days
```

They share the same editorial grammar, Kiko voice, visual style, base catalog, layout profile, map marker system, and validator rules. They must differ in approved stops, relationships, map composition, thematic content, mission numbering, and destination-specific assets.

### 12.1 Japan A — First Japan Explorer

```json
{
  "id": "japan-a-first-explorer-v1",
  "destination": "Japan",
  "language": "it",
  "ageBand": "6-8",
  "format": "A4",
  "trip": {
    "days": 3,
    "stops": [
      { "id": "tokyo", "label": "Tokyo", "kind": "city", "day": 1 },
      { "id": "kyoto", "label": "Kyoto", "kind": "city", "day": 2 }
    ],
    "relationships": [
      { "from": "Tokyo", "to": "Kyoto", "kind": "journey" }
    ]
  },
  "editorialFocus": [
    "modern-city",
    "historic-city",
    "journey-between-places",
    "tradition-and-innovation"
  ]
}
```

Japan A focuses on the transition from modern Tokyo to traditional Kyoto. Its map is a national destination overview with required labels `Japan`, `Tokyo`, and `Kyoto`, plus a deterministic Tokyo-to-Kyoto journey relationship.

Expected distinctive content includes urban observation, a travel or train element, a modern-versus-traditional comparison, and a final mission that connects the two cities.

### 12.2 Japan B — Nature and Culture Japan

```json
{
  "id": "japan-b-nature-culture-v1",
  "destination": "Japan",
  "language": "it",
  "ageBand": "6-8",
  "format": "A4",
  "trip": {
    "days": 3,
    "stops": [
      { "id": "kyoto", "label": "Kyoto", "kind": "city", "day": 1 },
      {
        "id": "arashiyama",
        "label": "Arashiyama",
        "kind": "nature-cultural-area",
        "parentPlace": "Kyoto",
        "day": 2
      },
      {
        "id": "nara",
        "label": "Nara",
        "kind": "city-nature-cultural-area",
        "day": 3
      }
    ],
    "relationships": [
      { "from": "Kyoto", "to": "Arashiyama", "kind": "local-excursion" },
      { "from": "Kyoto", "to": "Nara", "kind": "journey" }
    ]
  },
  "editorialFocus": [
    "temples-and-tradition",
    "nature-observation",
    "animals",
    "cultural-details",
    "careful-looking"
  ]
}
```

Japan B focuses on culture, nature, and animals across Kyoto, Arashiyama, and Nara. Its map is a local or regional composition with required labels `Kyoto`, `Arashiyama`, and `Nara`, plus both required relationships.

Expected distinctive content includes nature observation, bamboo or landscape imagery, an animal element, cultural detail, and a final mission about respectful observation.

Arashiyama is an MVP concretization of the earlier “nature area” proposal. It may be replaced later without changing the architecture or fixture contract shape.

### 12.3 Fixture acceptance rules

Both fixtures must:

- validate against the same request and itinerary contract;
- use age-band rules for 6–8 years;
- include one informational or narrative module and one activity per approved stop;
- include a map, a visual or coloring activity, and a final mission;
- use deterministic map labels and relationships;
- use only valid asset references in the final manifest;
- produce a printable PDF within configured page bounds.

The pair must also demonstrate:

- shared brand and layout resources;
- different `GuidePlan` content;
- different `MapBrief` content;
- different generated destination assets;
- isolated job and artifact namespaces;
- concurrent execution without cross-job contamination;
- partial regeneration of one guide without rebuilding the other.

## 13. MVP implementation sequence

### Phase 0: Verify the target runtime

Read the bundled documentation for the installed eve version and verify agent structure, typed tools, workflow steps, durable waits, sub-agents, web channel behavior, Next.js integration, sandbox execution, deployment behavior, and relevant limits.

Output: a small eve proof that runs two steps, pauses for user input, resumes, and sends a frontend-visible update in the deployment target.

### Phase 1: Create contracts and fixtures

Create the initial contracts, validators, and Japan A/B fixture files. Keep `GuidePlan` minimal and versioned. Add tests for the fixture requirements and age-band constraints.

### Phase 2: Build the job and artifact foundation

Implement the database repositories, artifact catalog, object-storage adapter, state transitions, idempotent step completion, event persistence, ownership checks, and test fakes.

### Phase 3: Build a deterministic renderer path

Render fixture content and map data into PDFs without real agents. Validate page dimensions, page count, asset references, SVG embedding, PDF integrity, and structured diagnostics.

### Phase 4: Build on-demand asset handling

Implement asset requirements, resolver, generator port, technical inspector, style/meaning validation boundary, manifest construction, and artifact persistence. Use a fake generator before connecting a real image provider.

### Phase 5: Build the deterministic map composer

Implement `MapBrief` validation and SVG composition for both Japan fixtures. Test required labels, markers, relationships, dimensions, repeatability, and non-navigation constraints.

### Phase 6: Connect the eve workflow

Implement the durable workflow as observable steps with artifact references, timeout policies, retry policies, idempotency keys, state transitions, public events, and durable user confirmation.

### Phase 7: Replace fakes progressively

Connect the real planner first, then content composer, research provider, asset generator, and bounded repair agent. Validate each output before enabling the next phase.

### Phase 8: Add concurrency and production controls

Add authentication, ownership, rate limits, per-user and global active-job limits, optimistic concurrency, download authorization, cleanup, cost budgets, and failure classification. Run Japan A and B concurrently and include retries.

### Phase 9: Deploy and verify on Vercel

Deploy the pinned eve version and verify workflows, sandbox, streaming, durable waits, resume after restart or deploy, object storage, signed or equivalent protected downloads, Agent Runs/runtime logs, privacy redaction, and cost measurements.

## 14. Required tests

### Unit tests

- state-transition rules;
- authorization policies;
- idempotent command handling;
- artifact lifecycle;
- dependency invalidation;
- contract validators;
- age-band rules;
- map composition;
- asset inspection;
- retry and budget policies.

### Integration tests

- database and artifact catalog;
- object storage upload and read;
- eve adapter and workflow checkpoints;
- sandbox renderer;
- PDF inspector;
- asset generator adapter;
- event replay and reconnection.

### End-to-end tests

- create a guide;
- confirm or edit itinerary;
- generate Japan A;
- generate Japan B;
- receive public progress events;
- recover from a retry;
- repair a controlled overflow;
- download only with authorization;
- run multiple jobs concurrently;
- redeploy or restart and resume a workflow.

### Differential A/B tests

Assert that A and B share brand and layout versions but differ in stops, relationships, map labels, map type, thematic modules, mission structure, and destination assets.

## 15. Failure handling and recovery

Each workflow step defines timeout, retry policy, idempotency key, cost budget, public event, and recovery behavior.

Retry only errors classified as temporary, such as provider availability or rate limits. Do not blindly retry invalid contracts, policy blocks, or deterministic renderer errors.

The bounded repair loop may:

- regenerate an affected content module;
- reduce content within configured limits;
- replace an incompatible activity;
- regenerate a missing asset;
- rerender affected pages.

The loop must stop after a maximum number of attempts, a total time limit, or a cost limit. The job becomes `failed` with a classified error when recovery is exhausted.

## 16. Observability and privacy

Every request, job, workflow, step, artifact, and provider operation receives a correlation reference. The system records phase duration, attempts, provider/model identifiers, artifact sizes, failure codes, and usage where available.

Eve Agent Runs and Vercel runtime logs provide runtime visibility. Application events and database records provide product-level state and ownership correlation. They are complementary surfaces.

Logs and traces must minimize personal data, especially data relating to children. Do not expose prompts, raw model traces, credentials, or unnecessary provider payloads to the frontend. Configure external telemetry recording only after reviewing input/output privacy and retention.

## 17. Concurrency and isolation

Every job uses an isolated namespace:

```text
owner or tenant → jobId → eve session → artifact IDs
```

The application enforces:

- per-user and global active-job limits;
- idempotency keys for commands and steps;
- optimistic concurrency for job transitions;
- immutable artifact IDs;
- event deduplication and sequence numbers;
- storage-key authorization;
- bounded retries and timeouts;
- cleanup of unreferenced temporary objects.

An external queue is an optional later adapter. The MVP keeps the dispatcher boundary so a queue can be added if measured concurrency or provider limits require it.

## 18. Definition of done

The MVP is ready for acceptance when:

1. an authenticated user creates a Japan guide job;
2. the job and input artifact are persisted;
3. eve starts a durable workflow;
4. the workflow can pause for itinerary confirmation and resume;
5. a validated `GuidePlan` is produced;
6. content modules are structured and age-appropriate;
7. destination assets can be generated on demand and inspected;
8. the map composer produces correct Japan A and Japan B SVGs;
9. the renderer produces printable PDFs;
10. deterministic validation produces a passing report;
11. a controlled failure triggers bounded repair or a classified failure;
12. accepted artifacts are reused during retry;
13. Japan A and B can run concurrently without cross-job contamination;
14. the frontend receives ordered public progress events;
15. only an authorized actor can download the final PDF;
16. the deployed system can be observed and its cost and latency measured;
17. the output can be reproduced from versioned fixtures, contracts, catalog references, and artifacts.

## 19. Decisions intentionally left open

The following decisions are implementation spikes, not architecture blockers:

- exact `GuidePlan` field schema;
- selected language model and model-routing policy;
- AI Gateway usage;
- research sources and provider;
- image-generation provider;
- database vendor;
- object-storage vendor;
- PDF renderer, with Typst as an initial candidate;
- authentication provider;
- exact Vercel plan and resource limits;
- final page-count range;
- asset cache and cross-job deduplication;
- whether to introduce an external queue;
- retention duration for intermediate and raw provider artifacts;
- payment and fulfillment flows.

These choices must be made through small, measured spikes and implemented behind the ports defined in this specification.

## 20. Approval boundary

Approval of this specification authorizes creation of the MVP implementation plan and repository scaffolding according to the architecture above. It does not authorize adding out-of-scope product features, fixing provider choices without a spike, or treating the initial `GuidePlan` schema as permanent.
