import { describe, expect, it } from "vitest";
import japanAJson from "@/../fixtures/japan/japan-a-first-explorer.v1.json";
import japanBJson from "@/../fixtures/japan/japan-b-nature-culture.v1.json";
import type { GuideRequest, GuidePlan } from "@/domain/contracts";
import type { GuideJob } from "@/domain/guide-job";
import { validateGuideRequest, validateGuidePlan, validateJapanFixture } from "@/validation/contract-validators";
import { composeMap } from "@/pipeline/map-composer";
import { validateMapBrief } from "@/validation/map-validator";
import { FakeAssetGenerator } from "@/adapters/providers/fake-asset-generator";
import { validateAsset } from "@/validation/asset-validator";
import { resolveAssets } from "@/pipeline/asset-pipeline";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { ArtifactService } from "@/application/services/artifact-service";
import { DurableGenerationOrchestrator } from "@/adapters/eve/generation-orchestrator";
import { MemoryJobRepository } from "@/adapters/memory/memory-job-repository";
import { EventBridge } from "@/adapters/eve/event-bridge";
import { FakeRenderer } from "@/adapters/providers/fake-renderer";
import { createRenderPipeline, defaultRenderSandbox } from "@/pipeline/render-pipeline";
import { inspectPdf } from "@/validation/pdf-validator";
import { InMemoryProtectedDownload } from "@/adapters/storage/protected-download";
import { DownloadService } from "@/application/services/download-service";
import { OwnerAuthorizationPolicy } from "@/application/policies/authorization-policy";
import { redactForPublicEvent } from "@/observability/redaction";
import { cleanupUnreferencedArtifacts } from "@/maintenance/cleanup-unreferenced-artifacts";

const A = japanAJson as GuideRequest;
const B = japanBJson as GuideRequest;
const makeJob = (id: string, ownerId: string, request: GuideRequest): GuideJob => ({ id, ownerId, request, status: "draft", phase: "draft", version: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

describe("Japan A/B MVP acceptance", () => {
  it("validates both requests and rejects malformed input", () => {
    expect(validateJapanFixture(A).status).toBe("passed"); expect(validateJapanFixture(B).status).toBe("passed");
    expect(validateGuideRequest({ ...A, language: "en" }).status).toBe("failed"); expect(validateGuideRequest({ ...A, ageBand: "9-12" }).status).toBe("failed");
  });
  it("composes deterministic, semantically different maps", () => {
    const briefA = { schemaVersion: "v1" as const, id: "a-map", mapType: "national-overview" as const, labels: ["Japan", "Tokyo", "Kyoto"], markers: [{ id: "tokyo", label: "Tokyo", stopId: "tokyo" }, { id: "kyoto", label: "Kyoto", stopId: "kyoto" }], relationships: [{ from: "tokyo", to: "kyoto", kind: "journey" }], navigationUse: false as const };
    const briefB = { schemaVersion: "v1" as const, id: "b-map", mapType: "local-regional" as const, labels: ["Kyoto", "Arashiyama", "Nara"], markers: [{ id: "kyoto", label: "Kyoto", stopId: "kyoto" }, { id: "arashiyama", label: "Arashiyama", stopId: "arashiyama" }, { id: "nara", label: "Nara", stopId: "nara" }], relationships: [{ from: "kyoto", to: "arashiyama", kind: "local-excursion" }, { from: "kyoto", to: "nara", kind: "journey" }], navigationUse: false as const };
    const a = composeMap(briefA, []); const b = composeMap(briefB, []); expect(a).toStrictEqual(composeMap(briefA, [])); expect(a).not.toStrictEqual(b); expect(validateMapBrief(briefA).status).toBe("passed"); expect(validateMapBrief(briefB).status).toBe("passed"); expect(a.svg).toContain("Tokyo"); expect(b.svg).toContain("Arashiyama");
  });
  it("resolves and validates destination assets through provider seams", async () => {
    const catalog = Object.assign(new MemoryArtifactCatalog(), { findCompatible: async () => null }); const blobs = new MemoryBlobStore(); const artifacts = new ArtifactService(catalog, blobs, { environment: "test" }); const generator = new FakeAssetGenerator();
    const requirements = A.trip.stops.map((s) => ({ schemaVersion: "v1" as const, id: `asset-${s.id}`, kind: "destination-illustration", description: s.label, stopId: s.id, ageBand: "6-8", outputKind: "png", styleVersion: "kiko-v1", semanticSubject: s.label }));
    const manifest = await resolveAssets(requirements, { catalog, generator, inspector: { inspect: async (asset, requirement) => validateAsset(asset, requirement?.printConstraints, requirement) }, artifacts, ownerId: "alice", jobId: "job-assets" });
    expect(manifest.validationStatus).toBe("passed"); expect(manifest.generatedReferences).toHaveLength(2); expect(generator.calls).toHaveLength(2); expect((await catalog.listForJob("job-assets")).every((a) => a.status === "available")).toBe(true);
  });
  it("runs isolated A/B workflows, persists artifacts, publishes events, and protects downloads", async () => {
    const jobs = new MemoryJobRepository(); const catalog = new MemoryArtifactCatalog(); const blobs = new MemoryBlobStore(); const artifacts = new ArtifactService(catalog, blobs, { environment: "test" }); const published: unknown[] = []; const bridge = new EventBridge({ publish: async (event) => { published.push(event); return event; } });
    const a = makeJob("job-a", "alice", A); const b = makeJob("job-b", "bob", B); await jobs.create(a); await jobs.create(b); const orchestrator = new DurableGenerationOrchestrator({ jobs, artifacts, events: bridge });
    await Promise.all([orchestrator.startGeneration({ jobId: a.id }), orchestrator.startGeneration({ jobId: b.id })]); await Promise.all([orchestrator.resumeGeneration({ jobId: a.id, action: { type: "approve-itinerary" } }), orchestrator.resumeGeneration({ jobId: b.id, action: { type: "approve-itinerary" } })]);
    const aa = await catalog.listForJob(a.id); const bb = await catalog.listForJob(b.id); expect(aa.map((x) => x.kind)).toEqual(expect.arrayContaining(["guide-plan", "map", "pdf", "validation-report", "published-pdf"])); expect(bb.map((x) => x.kind)).toEqual(expect.arrayContaining(["guide-plan", "map", "pdf", "validation-report", "published-pdf"])); expect(aa.every((x) => x.ownerId === "alice" && x.jobId === a.id)).toBe(true); expect(bb.every((x) => x.ownerId === "bob" && x.jobId === b.id)).toBe(true); expect(published).toHaveLength(6);
    const readyA = { ...a, status: "ready" as const }; const pdf = aa.find((x) => x.kind === "pdf")!; const downloads = new InMemoryProtectedDownload(); const service = new DownloadService({ findById: async () => readyA }, { findById: async (id: string) => catalog.getManifest(id) }, downloads, new OwnerAuthorizationPolicy()); await expect(service.issueReference("bob", a.id, pdf.id)).rejects.toThrow(); await expect(service.issueReference("alice", a.id, pdf.id)).resolves.toMatchObject({ url: expect.stringContaining("protected://") });
  });
  it("validates rendered A4 PDF output", async () => {
    const brief = { schemaVersion: "v1" as const, id: "map", mapType: "national-overview" as const, labels: ["Japan", "Tokyo", "Kyoto"], markers: [{ id: "tokyo", label: "Tokyo" }, { id: "kyoto", label: "Kyoto" }], relationships: [{ from: "tokyo", to: "kyoto", kind: "journey" }], navigationUse: false as const }; const svg = composeMap(brief, []); const document = await new FakeRenderer().render({ id: "guide", title: "Japan", modules: [{ id: "m", title: "Missione", content: "Osserva" }], map: { svg: svg.svg, labels: brief.labels }, assetReferences: [] }); expect((await inspectPdf(document)).status).toBe("passed"); expect(document.widthMm).toBe(210);
  });
  it("redacts diagnostics and cleans unreferenced artifacts", async () => {
    expect(redactForPublicEvent({ prompt: "secret", authorization: "token", childName: "private", nested: { ok: true } })).toEqual({ nested: { ok: true } }); const now = new Date("2026-08-21T00:00:00.000Z"); const live = { id: "live", storageKey: "live-key", expiresAt: "2026-08-20T00:00:00.000Z", referenced: true, activeJob: false }; const stale = { id: "stale", storageKey: "stale-key", expiresAt: "2026-08-20T00:00:00.000Z", referenced: false, activeJob: false }; const deleted: string[] = []; const cleanupCatalog = { listExpired: async () => [live, stale], get: async (id: string) => id === live.id ? live : stale, markDeleted: async (id: string) => { deleted.push(id); } }; await cleanupUnreferencedArtifacts(now, { dependencies: { catalog: cleanupCatalog, blobStore: { delete: async () => undefined } } }); expect(deleted).toEqual([stale.id]); expect(live.referenced).toBe(true);
  });
});
