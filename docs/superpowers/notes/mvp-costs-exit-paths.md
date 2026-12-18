# MVP costs (AI excluded) and zero-cost exit paths

> Checked 2026-08-22. Numbers re-verify before relying on them for budgeting.

## Managed stack — prototype scenario: €0/month (domain excluded)

| Component | Service | Free tier | Binding limit |
|---|---|---|---|
| Hosting + compute + eve workflow | Vercel Hobby | $0 | Non-commercial use only; 4 h/month Active CPU; hard caps, no overage possible |
| Database | Neon Free | $0 | 0.5 GB/project, 100 CU-hrs/month, scale-to-zero after 5 min idle, 10 branches |
| Artifact storage (PDF/images/SVG) | Vercel Blob Hobby | $0 | 1 GB storage, 10 GB transfer, 2k advanced ops (`put`) per month |
| Authentication | Clerk Hobby | $0 | 50k Monthly Retained Users/app (Feb 2026 pricing), hard cap |
| Domain | optional | ~$10–15/year | Skippable via `.vercel.app` during prototyping |

## What the limits mean in generated guides

- **Active CPU**: Chromium render ≈ 10–30 s active CPU/guide (I/O waits are not billed) → 4 h/month ≈ **500–1,000 guides/month** on Hobby.
- **Blob 1 GB**: illustrated PDF ≈ 3–5 MB → ~200–300 concurrent retained guides; the cleanup job keeps this bounded.
- **Neon 0.5 GB**: metadata only (KB-scale rows) → tens of thousands of jobs; never the bottleneck.
- **Clerk 50k MRU**: unreachable at MVP scale.
- First-binding limits are **render CPU** then storage — both measurable via the per-job budget metering task.

## Open-source / self-host exit path (€0 recurring)

Ports/adapters keep every swap local to one adapter:

| Managed | Open-source replacement | Effort |
|---|---|---|
| Vercel Functions + Workflow | **eve self-hosted** (documented path: `eve build` → Nitro server in `.output/`, local Workflow world, Docker sandbox) on an always-free VM or home server | Medium: ops burden moves to you (TLS, backups, updates) |
| Neon Postgres | SQLite/libSQL or same-box Postgres — `schema.sql` is plain SQL; rewrite repository adapter only | Small |
| Vercel Blob | Filesystem `BlobStore` adapter (single box) or MinIO — HMAC protected-download route unchanged (bytes location irrelevant) | Small |
| Clerk | better-auth or Auth.js (MIT) behind the same `IdentityProvider` port + equivalent `agent/channels/eve.ts` verification | Medium |
| Playwright/Chromium | Already open source; marginal render cost zero on own hardware | None |

## Policy decided

1. Stay on free tiers while validating; self-host only when a real constraint appears.
2. Write replacement adapters (SQLite/filesystem/better-auth) only when needed — YAGNI now.
3. Caveats: Hobby forbids commercial use → Pro ($20/mo incl. $20 credit) or self-host at first commercial use; Neon free compute sleeps after 5 min idle (slow first request).
4. AI remains the dominant cost line once models/research/images are added back — infrastructure above is noise by comparison.

Sources: vercel.com/pricing · vercel.com/docs/functions/usage-and-pricing · vercel.com/docs/plans/hobby · neon.com/pricing · neon.com/docs/introduction/plans · vercel.com/docs/vercel-blob/usage-and-pricing · clerk.com/changelog/2026-02-05-new-plans-more-value · clerk.com/pricing
