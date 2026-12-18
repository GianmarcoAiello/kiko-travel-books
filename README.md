# Kiko Travel Books

An agentic web app that turns a family's **real travel itinerary** into a personalized, printable A4 guide for kids — researched, written, illustrated and validated by a durable AI pipeline, with human approval gates built into the flow. A sort of **Lonely Planet for children**: content about the places they will actually visit, narrated by a mascot.

> **Status:** personal prototype, in active development — built to explore what a durable, human-approved agentic pipeline looks like end to end. The offline test suite runs with `npm install && npx vitest run`.
>
> **Known limitation:** durable-run resumption after approval stalls in the current Eve version — approvals transition the job correctly, but the resumed turn does not execute. The fallback parks the job between phases (nothing is lost). Fixing it is the next item, before the eval harness.

## The idea

A parent (or a relative, as a gift) enters **destination, stops, duration and the child's interests** — "Rome, 3 days, 6 years old, dinosaurs and treasure hunts" — and gets a 12–16 page printable PDF: age-adapted historical facts, visual maps and treasure hunts per day, line-art illustrations of monuments ready to color, mini-games, and a stamp-collecting passport as opener and closer.

Two design constraints shape everything:

- **Real places, not invented content.** The pipeline researches actual sources per stop; the agent is forbidden from inventing opening hours, prices or history — "if research is missing, say so".
- **No children's personal data.** The brief carries a first name at most; the agent is contractually bounded from storing anything more.

## The agentic flow

The interesting problem: generating a validated 12–16 page artifact is a **long, expensive, multi-step workflow with human checkpoints in the middle**. That rules out a simple request/response LLM call, and it is why the pipeline is built on durable execution.

```
parent brief ──► job (Neon) ──► HITL gate ──► durable Eve session ──► artifacts (Vercel Blob)
                                     │                │
                          "needs-itinerary-          step events ──► live UI
                           confirmation" park        (job_events table)

pipeline tools, in order:
  generate_guide_plan ─► research_place ─► compose_content ─► resolve_assets
  ─► compose_map ─► render_and_validate ─► publish_guide
```

1. **The brief is a typed contract** (`GuideRequest`, zod-validated: schema version, age band, format, stops). Normalization is deterministic — the agent may never edit stops, days or relationships itself.
2. **Approval comes *before* any work.** The job parks at `needs-itinerary-confirmation`; nothing runs until the family confirms the itinerary. HITL here is not a compromise, it is the product: the family signs off on what will be researched.
3. **A durable Eve session drives the turn.** Each step is a tool call whose events are persisted (`job_events`): job state, events and artifacts are durable on Postgres and resumable by job id; the tool session itself is in-process, so a serverless cold start rebuilds it only partially — that is exactly where the known resumption limitation lives (see below). The first `research_place` call is approval-gated and pauses the turn automatically.
4. **Model → Code → Humans.** The agent's creativity goes into *choosing what to research and how to narrate progress*; every deterministic decision (normalization, safety and readability limits, validation, the final publish gate) is computed by code; humans approve at the gates. Validation failures are fixed by regenerating, never by ignoring.
5. **Budget metering is built in.** Each job carries configurable per-job usage caps (model calls, tokens, image generations, renders, render CPU) enforced by a usage policy (`canStartJob` / `canRetry`) before work starts.

## Components

| Component | Choice | Role |
|---|---|---|
| Web app | Next.js (App Router) | Brief form, live run view (step events polled from `job_events` with a cursor), signed PDF download |
| Agent orchestration | Vercel Eve 0.42 | Durable agent runs: filesystem-based agent definition, checkpointed turns, resumable sessions |
| LLM | Vercel AI Gateway (OpenAI-compatible) | Structured outputs for planning and composition; role-based model config |
| Research | Exa API | Real web sources per stop, feeding the "no invented facts" rule |
| Illustrations | Image model via the gateway | Line-art coloring-book style, validated before use |
| PDF | Chromium (Playwright) + pdf-lib | A4 rendering and programmatic inspection (page count, dimensions, map embedding) |
| Persistence | Neon Postgres | Jobs, step events, artifacts registry, users (owner = Clerk subject) |
| Auth | Clerk | Sign-in; every artifact route is owner-checked (cross-owner rejection is a tested invariant) |
| Storage | Vercel Blob | Protected artifacts; downloads behind HMAC-signed URLs |
| Contracts | zod | Source of truth for the brief and internal record contracts |
| Tests | vitest | 236 tests (unit / integration / e2e / acceptance), offline |

## What is tested

The offline suite acts as release gates, including:

- **Authorization:** owner checks on every artifact route, cross-owner rejection.
- **Workflow durability:** concurrent A/B workflow starts and resumes, artifact persistence, job/artifact namespace isolation.
- **HITL:** approve/reject transitions, parking between phases, resumed runs.
- **Content safety:** age-band validation, invalid-language rejection, deterministic map composition (non-navigational semantics), required labels.
- **Cleanup:** public diagnostic redaction, purge of unreferenced artifacts.
- A full **acceptance report** for the Japan A/B MVP covers the end-to-end contract: request validation, on-demand asset generation and persistence, protected downloads, A4 geometry and map embedding — through a renderer test seam, with fake providers (no external calls, no cost).

## Known limitations and roadmap

1. **Durable-run resumption after approval** stalls (approvals resolve, the resumed turn does not execute). Current fallback: the job parks between phases, so no work is lost and the family can retry cleanly. Fixing this in the Eve service layer is the top item.
2. **No eval harness yet.** The offline suite checks plumbing and invariants, not content quality. The roadmap starts here: hand-labelled golden sets for the editorial modules, an LLM-as-a-judge calibrated against adult review, and safety metrics — before any prompt tuning.
3. **Resume is fire-and-forget in the current prototype** (the API route does not await or surface resumption errors), and the asset catalog is in-memory: both are prototype shortcuts on the path to the resumption fix.
4. **Load is untested.** The architecture is serverless by design (stateless app, durable orchestrator, managed Postgres, object storage), but no load testing has happened — that is the second roadmap item, before any real traffic.

## Repo notes

- `idea.md` and `decisioni-prodotto.md` (in Italian) hold the product concept and product decisions.
- `agent/instructions.md` is the editorial agent's system prompt, including its boundaries ("only tool outputs are facts", "never store children's personal data").
- Without `KIKO_MODEL_NAME` the agent falls back to a deterministic mock model
  (scripted tool choices): the full pipeline runs, the intelligence does not.
- `docs/superpowers/` holds the working plans and session notes from the build.

