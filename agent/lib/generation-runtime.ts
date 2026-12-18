import type { GuideRequest } from "@/domain/contracts";
import type { GuideJob } from "@/domain/guide-job";
import { ArtifactService } from "@/application/services/artifact-service";
import { GatewayModelRuntime, gatewayModelRuntimeConfig } from "@/adapters/providers/gateway-model-runtime";
import { ExaResearchProvider, exaResearchProviderConfig } from "@/adapters/providers/exa-research-provider";
import { GatewayImageProvider, gatewayImageProviderConfig } from "@/adapters/providers/gateway-image-provider";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryAssetCatalog } from "@/adapters/memory/memory-asset-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { NeonArtifactCatalog } from "@/adapters/database/neon-artifact-catalog";
import { VercelBlobStore } from "@/adapters/storage/blob-blob-store";
import type { ResearchProvider, ResearchResult, StructuredModelRuntime, ImageProvider } from "@/ports/providers";
import type { AssetGenerator } from "@/pipeline/asset-pipeline";
import type { WorkflowArtifact, WorkflowStepContext } from "@/pipeline/workflow-steps";

/**
 * Shared authored runtime for the generation tools: one artifact store and one
 * per-job session registry, created lazily inside tool execution so a missing
 * provider env var never breaks module discovery.
 */

// Env-based composition mirrors app/api/guides/runtime.ts: real durable
// adapters when the credentials exist (the eve service inherits the Vercel
// project env), memory fallbacks for local runs without them.
const artifactCatalog = process.env.DATABASE_URL ? new NeonArtifactCatalog(process.env.DATABASE_URL) : new MemoryArtifactCatalog();
const blobStore = process.env.BLOB_READ_WRITE_TOKEN
  ? new VercelBlobStore({
      token: process.env.BLOB_READ_WRITE_TOKEN,
      downloadSecret: process.env.KIKO_DOWNLOAD_SECRET ?? "",
      baseUrl: process.env.KIKO_APP_BASE_URL,
    })
  : new MemoryBlobStore();
export const assetCatalog = new MemoryAssetCatalog();
export const artifactService = new ArtifactService(artifactCatalog, blobStore, {
  environment: process.env.KIKO_ENVIRONMENT ?? process.env.VERCEL_ENV ?? "local-dev",
});

export type GenerationSession = {
  job: GuideJob;
  /** Persisted manifests by artifact id, mirroring WorkflowStepContext.artifacts. */
  artifacts: Map<string, WorkflowArtifact>;
  /** Parsed payloads of key artifacts (plan, map, ...) for downstream tools. */
  payloads: Map<string, unknown>;
  research: ResearchResult[];
};

const sessions = new Map<string, GenerationSession>();

export class SessionNotFoundError extends Error {
  constructor(jobId: string) {
    super(`No generation session for job "${jobId}". Call generate_guide_plan with the guide brief first.`);
  }
}

export function createGenerationSession(request: GuideRequest, ownerId: string, jobId?: string): GenerationSession {
  // The app job id (path-safe UUID) keys the session when the orchestrator
  // provides it, so agent artifacts land under the same job the app tracks.
  const id = jobId ?? request.id;
  const existing = sessions.get(id);
  if (existing) return existing;
  const now = new Date().toISOString();
  const job: GuideJob = { id, ownerId, request, status: "normalizing", phase: "normalizing", version: 0, createdAt: now, updatedAt: now };
  const session: GenerationSession = { job, artifacts: new Map(), payloads: new Map(), research: [] };
  sessions.set(job.id, session);
  return session;
}

export function getGenerationSession(jobId: string): GenerationSession {
  const session = sessions.get(jobId);
  if (!session) throw new SessionNotFoundError(jobId);
  return session;
}

export function findManifest(session: GenerationSession, kind: string): WorkflowArtifact | undefined {
  return [...session.artifacts.values()].find((artifact) => artifact.kind === kind);
}

/** Mirrors workflow-steps' persist() keying so repeat tool calls reuse artifacts. */
export function stepIdempotencyKey(session: GenerationSession, stepKey: string): string {
  return `${session.job.id}:${stepKey}:v${session.job.version}:a0`;
}

export async function persistedArtifact(jobId: string, idempotencyKey: string): Promise<WorkflowArtifact | undefined> {
  const manifests = await artifactService.listForJob(jobId);
  return manifests.find((candidate) => candidate.idempotencyKey === idempotencyKey && candidate.status === "available");
}

export function rememberManifest(session: GenerationSession, manifest: WorkflowArtifact): void {
  session.artifacts.set(manifest.id, manifest);
}

export function stepContext(session: GenerationSession, dependencyIds: string[]): WorkflowStepContext {
  return { job: session.job, artifacts: session.artifacts, artifactService, dependencyIds };
}

/** Reads and caches an artifact payload; repeat calls never touch the blob store twice. */
export async function loadPayload<T>(session: GenerationSession, key: string, artifact: WorkflowArtifact): Promise<T> {
  const cached = session.payloads.get(key);
  if (cached !== undefined) return cached as T;
  const bytes = await artifactService.readArtifact(artifact);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as T;
  session.payloads.set(key, parsed);
  return parsed;
}

export async function loadStoredPayloads(jobId: string, kind: string): Promise<unknown[]> {
  const manifests = await artifactService.listForJob(jobId);
  const loaded: unknown[] = [];
  for (const manifest of manifests.filter((candidate) => candidate.kind === kind)) {
    loaded.push(JSON.parse(new TextDecoder().decode(await artifactService.readArtifact(manifest))));
  }
  return loaded;
}

export function modelRuntime(): StructuredModelRuntime {
  return new GatewayModelRuntime(gatewayModelRuntimeConfig());
}

export function researchProvider(): ResearchProvider {
  return new ExaResearchProvider(exaResearchProviderConfig(), modelRuntime());
}

export function imageProvider(): ImageProvider {
  return new GatewayImageProvider(gatewayImageProviderConfig());
}

/** A4 portrait printable width in inches (210mm minus 28mm margins). */
const A4_CONTENT_WIDTH_INCHES = (210 - 28) / 25.4;

/**
 * Bridges the ImageProvider port to the AssetGenerator port the asset pipeline
 * consumes. Print dpi is derived from pixel width against the full A4 content
 * width, so undersized generations fail inspection instead of printing blurry.
 */
export function imageAssetGenerator(): AssetGenerator {
  const provider = imageProvider();
  return {
    async generate(requirement) {
      const output = await provider.generate({ requirement, idempotencyKey: `asset:${requirement.id}` });
      return {
        artifactId: requirement.id,
        requirementId: requirement.id,
        kind: requirement.kind,
        ...(requirement.stopId ? { stopId: requirement.stopId } : {}),
        semanticSubject: requirement.semanticSubject ?? requirement.id,
        styleVersion: requirement.styleVersion ?? "kiko-v1",
        outputKind: requirement.outputKind ?? "png",
        ageBand: requirement.ageBand ?? "6-8",
        width: output.width,
        height: output.height,
        resolutionDpi: Math.round(output.width / A4_CONTENT_WIDTH_INCHES),
        hasAlpha: output.mimeType === "image/png",
        fileSizeBytes: output.data.byteLength,
        contentType: output.mimeType,
        bytes: output.data,
      };
    },
  };
}

/** Stable storage owner for a turn; eve authenticates local development as "local-dev". */
export function ownerFromSessionAuth(session: { auth?: { current?: { principalId?: string } | null } } | undefined): string {
  return session?.auth?.current?.principalId ?? "kiko-local-dev";
}
