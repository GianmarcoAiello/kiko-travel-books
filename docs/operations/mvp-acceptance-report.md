# Japan MVP Acceptance Report

**Test date:** 2026-08-21  
**Environment:** local test infrastructure  
**Fixtures:** `japan-a-first-explorer.v1.json`, `japan-b-nature-culture.v1.json`  
**Contract:** `v1`  
**Brand/layout:** `mvp-v1` / `a4-portrait-v1`  
**Renderer:** `FakeRenderer` test seam; PDF inspection uses the MVP marker-based inspector  
**Providers:** fake asset generator and in-process provider seams; no external provider calls or cost incurred

## Acceptance coverage

The suite in `tests/e2e/japan-mvp.acceptance.test.ts` covers:

- Japan A/B request and fixture validation, including invalid language and age-band rejection.
- Deterministic map composition, required labels, relationships, non-navigation semantics, and A/B map differences.
- On-demand destination asset generation, inspection, persistence, and available artifact status.
- Concurrent A/B workflow starts and resumes, workflow artifact persistence, event publication, and job/artifact namespace isolation.
- Protected PDF download authorization, including cross-owner rejection.
- A4 PDF dimensions, page count, map embedding, and asset-reference validation through the renderer seam.
- Public diagnostic redaction and cleanup of unreferenced artifacts.

## Results

Run locally with Node 24 using:

```text
npm test -- tests/e2e/japan-mvp.acceptance.test.ts
npm test
npm run typecheck
npm run build
```

The acceptance test is intended to be run in the Node 24 environment required by `eve`. Deployment/staging verification was not available in this isolated worktree, so no claim is made about Vercel behavior, deployed event delivery, or deployed workflow resume.

## Known limitations

- The current workflow adapter is the in-process durable-boundary implementation; a real eve deployment check remains an operational follow-up.
- The renderer and PDF inspector are test seams emitting/validating marker-based PDF bytes rather than a production PDF engine.
- The current workflow fixture path does not persist a ready job transition itself; download authorization is tested with the ready state projection supplied to the download service.
- Controlled retry, bounded overflow repair, and restart/resume behavior remain represented by lower-level integration/unit coverage and need a deployed durable-run harness for full acceptance evidence.
- No external provider calls were made; provider latency, availability, and cost were therefore not measured.
