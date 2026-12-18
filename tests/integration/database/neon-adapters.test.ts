import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { ConcurrentTransitionError } from "@/domain/errors";
import type { GuideJob } from "@/domain/guide-job";
import type { GuideRequest } from "@/domain/contracts";
import { NeonJobRepository } from "@/adapters/database/neon-job-repository";
import { NeonArtifactCatalog } from "@/adapters/database/neon-artifact-catalog";
import { NeonEventPublisher } from "@/adapters/database/neon-event-publisher";
import { NeonCommandStore } from "@/adapters/database/neon-command-store";
import { NeonUsageMeter } from "@/adapters/database/neon-usage-meter";

/** Applies src/adapters/database/schema.sql so tests only need DATABASE_URL. */
async function applySchema(sql: NeonQueryFunction<false, false>): Promise<void> {
  const ddl = readFileSync(new URL("../../../src/adapters/database/schema.sql", import.meta.url), "utf8");
  const statements = ddl
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const statement of statements) await sql.query(statement);
}

const request = {
  schemaVersion: "v1", id: "request-1", collection: "kiko-travel-books", destination: "Japan", language: "it",
  ageBand: "6-8", format: "A4", activityProfile: "standard", tripDuration: 3,
  trip: { days: 3, stops: [{ id: "tokyo", label: "Tokyo", kind: "city", day: 1 }], relationships: [] },
  editorialFocus: ["cities"],
} as GuideRequest;

describe.skipIf(!process.env.DATABASE_URL)("neon persistence adapters", () => {
  const prefix = `t2-${randomUUID()}`;
  const ownerId = `${prefix}-owner`;
  const now = () => new Date().toISOString();
  const makeJob = (name: string, extra: Partial<GuideJob> = {}): GuideJob => ({
    id: `${prefix}-${name}`, ownerId, request, status: "draft", phase: "draft", version: 0,
    createdAt: now(), updatedAt: now(), ...extra,
  });

  let sql: NeonQueryFunction<false, false>;
  let jobs: NeonJobRepository;
  let artifacts: NeonArtifactCatalog;
  let publisher: NeonEventPublisher;
  let commands: NeonCommandStore;

  beforeAll(async () => {
    sql = neon(process.env.DATABASE_URL!);
    await applySchema(sql);
    jobs = new NeonJobRepository(process.env.DATABASE_URL);
    artifacts = new NeonArtifactCatalog(process.env.DATABASE_URL);
    publisher = new NeonEventPublisher(process.env.DATABASE_URL);
    commands = new NeonCommandStore(process.env.DATABASE_URL);
  });

  afterAll(async () => {
    if (!process.env.DATABASE_URL || !sql) return;
    const like = `${prefix}%`;
    await sql.query("DELETE FROM job_events WHERE job_id LIKE $1", [like]);
    await sql.query("DELETE FROM artifact_manifests WHERE job_id LIKE $1", [like]);
    await sql.query("DELETE FROM guide_jobs WHERE id LIKE $1", [like]);
    await sql.query("DELETE FROM command_results WHERE owner_id LIKE $1", [like]);
  });

  it("round-trips a job through create and getById including optional eve fields", async () => {
    const job = makeJob("job-roundtrip", { eveSessionId: "sess-1", eveRunId: "run-1", pendingInputRequestId: "pir-1" });
    await expect(jobs.create(job)).resolves.toEqual(job);
    await expect(jobs.getById(job.id)).resolves.toEqual(job);
    await expect(jobs.getById(`${prefix}-missing-job`)).resolves.toBeNull();
  });

  it("returns the original job when create repeats an id", async () => {
    const job = makeJob("job-idem");
    const first = await jobs.create(job);
    await expect(jobs.create({ ...job, status: "cancelled" })).resolves.toEqual(first);
    await expect(jobs.getById(job.id)).resolves.toEqual(first);
  });

  it("persists transitions and bumps the version", async () => {
    const job = makeJob("job-transition");
    await jobs.create(job);
    const updated = await jobs.transition(job.id, { type: "normalization.started" }, 0);
    expect(updated.version).toBe(1);
    expect(updated.status).toBe("normalizing");
    expect(updated.phase).toBe("normalizing");
    await expect(jobs.getById(job.id)).resolves.toMatchObject({ version: 1, status: "normalizing", phase: "normalizing" });
  });

  it("rejects a stale expectedVersion like ConcurrentTransitionError and leaves the job untouched", async () => {
    const job = makeJob("job-conflict");
    await jobs.create(job);
    await jobs.transition(job.id, { type: "normalization.started" }, 0);
    await expect(jobs.transition(job.id, { type: "normalization.started" }, 0)).rejects.toBeInstanceOf(ConcurrentTransitionError);
    await expect(jobs.transition(job.id, { type: "normalization.started" }, 0)).rejects.toMatchObject({
      name: "ConcurrentTransitionError", message: "job version conflict",
    });
    await expect(jobs.transition(`${prefix}-ghost`, { type: "normalization.started" }, 0)).rejects.toThrow(/job not found/);
    await expect(jobs.getById(job.id)).resolves.toMatchObject({ version: 1, status: "normalizing" });
  });

  it("creates manifests idempotently and resolves them by idempotency key", async () => {
    const job = makeJob("job-manifest");
    await jobs.create(job);
    const input = {
      ownerId, jobId: job.id, kind: "guide-pdf", storageKey: `guides/${prefix}/a.pdf`,
      contentType: "application/pdf", size: 42, idempotencyKey: `${prefix}-idem-1`,
    };
    const first = await artifacts.createManifest(input);
    expect(first.status).toBe("created");
    expect(first.createdAt).toBe(first.updatedAt);
    const repeat = await artifacts.createManifest({ ...input, size: 999 });
    expect(repeat.id).toBe(first.id);
    expect(repeat.size).toBe(42);
    await expect(artifacts.findByIdempotency(ownerId, job.id, input.idempotencyKey)).resolves.toEqual(first);
    const available = await artifacts.markAvailable(first.id);
    expect(available.status).toBe("available");
    expect(await artifacts.markAvailable(first.id).then((m) => m.status)).toBe("available");
    await expect(artifacts.getManifest(first.id)).resolves.toMatchObject({ status: "available", storageKey: input.storageKey });
    await expect(artifacts.getManifest(`${prefix}-no-artifact`)).resolves.toBeNull();
  });

  it("round-trips optional manifest metadata", async () => {
    const job = makeJob("job-meta");
    await jobs.create(job);
    const base = {
      ownerId, jobId: job.id, kind: "map-svg", contentType: "image/svg+xml", size: 7, stepKey: "map",
      idempotencyKey: `${prefix}-idem-meta`,
    };
    const manifest = await artifacts.createManifest({
      ...base, storageKey: `maps/${prefix}/m.svg`,
      dependencyIds: [`${prefix}-dep-1`, `${prefix}-dep-2`], expiresAt: now(),
    });
    await expect(artifacts.getManifest(manifest.id)).resolves.toEqual(manifest);
    await expect(artifacts.listForJob(job.id)).resolves.toEqual([manifest]);
  });

  it("enforces artifact lifecycle rules and immutable supersede semantics", async () => {
    const job = makeJob("job-lifecycle");
    await jobs.create(job);
    const input = (key: string) => ({
      ownerId, jobId: job.id, kind: "guide-pdf", contentType: "application/pdf", size: 1,
      storageKey: `guides/${prefix}/${key}.pdf`, idempotencyKey: `${prefix}-${key}`,
    });
    const created = await artifacts.createManifest(input("lc-a"));
    const replacement = await artifacts.createManifest(input("lc-b"));
    await expect(artifacts.markQuarantined(created.id)).rejects.toThrow("cannot transition artifact from created to quarantined");
    await expect(artifacts.supersede(created.id, replacement.id)).rejects.toThrow("only available artifacts can be superseded");
    await artifacts.markFailed(created.id);
    await expect(artifacts.supersede(created.id, replacement.id)).rejects.toThrow("only available artifacts can be superseded");
    await artifacts.markQuarantined(created.id);
    await artifacts.markDeleted(created.id);
    await artifacts.markAvailable(replacement.id);
    const otherOwner = await artifacts.createManifest({
      ownerId: `${prefix}-stranger`, jobId: job.id, kind: "guide-pdf", contentType: "application/pdf",
      size: 1, storageKey: `guides/${prefix}/stranger.pdf`, idempotencyKey: `${prefix}-idem-stranger`,
    });
    await expect(artifacts.supersede(replacement.id, otherOwner.id)).rejects.toThrow("artifacts must share owner and job");
    await expect(artifacts.supersede(`${prefix}-ghost`, replacement.id)).rejects.toThrow(`artifact not found: ${prefix}-ghost`);
    await expect(artifacts.supersede(created.id, `${prefix}-ghost`)).rejects.toThrow(`artifact not found: ${prefix}-ghost`);
    await expect(artifacts.listForJob(job.id)).resolves.toHaveLength(3);
  });

  it("supersedes available artifacts once and replays the same supersede idempotently", async () => {
    const job = makeJob("job-supersede");
    await jobs.create(job);
    const input = (key: string) => ({
      ownerId, jobId: job.id, kind: "guide-pdf", contentType: "application/pdf", size: 1,
      storageKey: `guides/${prefix}/${key}.pdf`, idempotencyKey: `${prefix}-${key}`,
    });
    const old = await artifacts.createManifest(input("sup-old"));
    const replacement = await artifacts.createManifest(input("sup-new"));
    await artifacts.markAvailable(old.id);
    await artifacts.markAvailable(replacement.id);
    await artifacts.supersede(old.id, replacement.id);
    await expect(artifacts.getManifest(old.id)).resolves.toMatchObject({ status: "superseded", replacementId: replacement.id });
    await artifacts.supersede(old.id, replacement.id);
    await expect(artifacts.getManifest(old.id)).resolves.toMatchObject({ status: "superseded", replacementId: replacement.id });
  });

  it("assigns increasing per-job sequences and replays events after a sequence", async () => {
    const job = makeJob("job-events");
    await jobs.create(job);
    const first = await publisher.publish({ jobId: job.id, type: "e.one", job: { status: "draft", phase: "draft" }, progress: 10, payload: { note: "one" } });
    const second = await publisher.publish({ jobId: job.id, type: "e.two", job: { status: "normalizing", phase: "normalizing" }, payload: { credentials: "secret" } });
    const third = await publisher.publish({ eventId: `${prefix}-evt-fixed`, jobId: job.id, type: "e.three", job: { status: "queued", phase: "queued" } });
    expect([first.sequence, second.sequence, third.sequence]).toEqual([1, 2, 3]);
    expect(first.eventId).toBe(`${job.id}-1`);
    expect(third.eventId).toBe(`${prefix}-evt-fixed`);
    expect(second.payload).toBeUndefined();
    expect((await publisher.list(job.id)).map((event) => event.type)).toEqual(["e.one", "e.two", "e.three"]);
    expect((await publisher.list(job.id, 1)).map((event) => event.sequence)).toEqual([2, 3]);
    await expect(publisher.list(`${prefix}-no-events`)).resolves.toEqual([]);
  });

  it("replays the stored event when a publish repeats an eventId", async () => {
    const job = makeJob("job-event-idem");
    await jobs.create(job);
    const first = await publisher.publish({ eventId: `${prefix}-evt-dup`, jobId: job.id, type: "e.dup", job: { status: "draft", phase: "draft" } });
    const again = await publisher.publish({ eventId: `${prefix}-evt-dup`, jobId: job.id, type: "e.dup", job: { status: "draft", phase: "draft" }, progress: 99 });
    expect(again).toEqual(first);
    expect(await publisher.list(job.id)).toHaveLength(1);
  });

  it("stores command results idempotently per owner and key", async () => {
    const key = `${prefix}-cmd-1`;
    await commands.save(ownerId, key, { jobId: "job-1", replayed: false });
    await expect(commands.find(ownerId, key)).resolves.toEqual({ jobId: "job-1", replayed: false });
    await commands.save(ownerId, key, { jobId: "overwritten" });
    await expect(commands.find(ownerId, key)).resolves.toEqual({ jobId: "job-1", replayed: false });
    await expect(commands.find(`${prefix}-stranger`, key)).resolves.toBeNull();
    await expect(commands.find(ownerId, `${prefix}-unknown-key`)).resolves.toBeNull();
  });

  it("meters usage counters per job and aggregates active usage per owner", async () => {
    const meter = new NeonUsageMeter(process.env.DATABASE_URL);
    const activeJob = makeJob("job-meter-active");
    const draftJob = makeJob("job-meter-draft");
    await jobs.create(activeJob);
    await jobs.create(draftJob);
    await expect(meter.usage(activeJob.id)).resolves.toEqual({ modelCalls: 0, modelTokensIn: 0, modelTokensOut: 0, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 });
    await meter.add(ownerId, activeJob.id, { modelCalls: 2, modelTokensIn: 120, modelTokensOut: 30 });
    await meter.add(ownerId, activeJob.id, { modelCalls: 1, imageGenerations: 1, renderCount: 1, renderCpuMs: 250 });
    await meter.add(ownerId, draftJob.id, { modelCalls: 7 });
    await expect(meter.usage(activeJob.id)).resolves.toEqual({ modelCalls: 3, modelTokensIn: 120, modelTokensOut: 30, imageGenerations: 1, renderCount: 1, renderCpuMs: 250 });
    // Draft jobs are excluded from the active aggregate; move the active job out
    // of draft (as routes do before generation) so only its usage counts.
    await jobs.transition(activeJob.id, { type: "normalization.started" }, 0);
    await expect(meter.activeUsageForOwner(ownerId)).resolves.toEqual({ modelCalls: 3, modelTokensIn: 120, modelTokensOut: 30, imageGenerations: 1, renderCount: 1, renderCpuMs: 250 });
    await jobs.transition(draftJob.id, { type: "normalization.started" }, 0);
    await expect(meter.activeUsageForOwner(ownerId)).resolves.toMatchObject({ modelCalls: 10, imageGenerations: 1 });
    await jobs.transition(draftJob.id, { type: "job.cancelled" }, 1);
    await expect(meter.activeUsageForOwner(ownerId)).resolves.toMatchObject({ modelCalls: 3 });
    await expect(meter.add(ownerId, `${prefix}-ghost`, { modelCalls: 1 })).rejects.toThrow(`job not found: ${prefix}-ghost`);
    await expect(meter.usage(`${prefix}-ghost`)).rejects.toThrow(`job not found: ${prefix}-ghost`);
    await expect(meter.activeUsageForOwner(`${prefix}-stranger`)).resolves.toEqual({ modelCalls: 0, modelTokensIn: 0, modelTokensOut: 0, imageGenerations: 0, renderCount: 0, renderCpuMs: 0 });
  });
});
