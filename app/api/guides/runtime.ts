import { commandContext, type CommandContext } from "@/application/commands/create-guide-job";
import { MemoryJobRepository } from "@/adapters/memory/memory-job-repository";
import { NeonJobRepository } from "@/adapters/database/neon-job-repository";
import { MemoryEventPublisher } from "@/adapters/memory/memory-event-publisher";
import { NeonEventPublisher } from "@/adapters/database/neon-event-publisher";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { NeonArtifactCatalog } from "@/adapters/database/neon-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { VercelBlobStore } from "@/adapters/storage/blob-blob-store";
import { MemoryCommandStore } from "@/adapters/memory/memory-command-store";
import { NeonCommandStore } from "@/adapters/database/neon-command-store";
import { MemoryUsageMeter } from "@/adapters/memory/memory-usage-meter";
import { NeonUsageMeter } from "@/adapters/database/neon-usage-meter";
import { JobEventService, type InternalGuideEvent } from "@/application/services/job-event-service";
import { ArtifactService } from "@/application/services/artifact-service";
import { UsageMeter, usageBudgetCapsFromEnv } from "@/application/services/usage-meter";
import { ModelGuidePlanner } from "@/application/services/planning-service";
import { GatewayModelRuntime, gatewayModelRuntimeConfig } from "@/adapters/providers/gateway-model-runtime";
import { DurableGenerationOrchestrator, type GenerationOrchestrator } from "@/adapters/eve/generation-orchestrator";
import { EveGenerationOrchestrator } from "@/adapters/eve/eve-generation-orchestrator";
import { EventBridge, type PublicGuideEvent } from "@/adapters/eve/event-bridge";
import type { GuideJobEventPublisher } from "@/application/services/job-event-service";
import type { ArtifactCatalog, GuideJobRepository } from "@/ports/persistence";
import type { BlobStore } from "@/ports/storage";
import type { CommandStore } from "@/ports/commands";
import type { GuidePlanner } from "@/ports/providers";

/**
 * Composition root for the guide API routes. Adapter selection is env-based:
 * real adapters when their env vars exist, memory fallbacks otherwise, so unit
 * and integration tests run without infrastructure. The env parameter is
 * injectable to make selection unit-testable (no Proxy wrappers — plain
 * construction, with the Neon HTTP driver connecting lazily on first query).
 */
export type RuntimeEnv = Partial<NodeJS.ProcessEnv>;

export type AppRuntime = {
  /** Artifact storage-key namespace label; kept accurate for the deployment. */
  environment: string;
  /** HMAC secret for signed download URLs, sourced once here for both the signing adapter and the verifying route. */
  downloadSecret: string;
  context: CommandContext;
  jobs: GuideJobRepository;
  eventPublisher: GuideJobEventPublisher;
  events: JobEventService;
  artifactCatalog: ArtifactCatalog;
  blobStore: BlobStore;
  artifacts: ArtifactService;
  eventBridge: EventBridge;
  orchestrator: GenerationOrchestrator;
  commands: CommandStore;
  usageMeter: UsageMeter;
};

/** The real planner is wired when the gateway model id is configured; otherwise steps fall back to the template plan. */
function optionalPlanner(env: RuntimeEnv): GuidePlanner | undefined {
  if (!env.KIKO_MODEL_NAME || !env.KIKO_MODEL_NAME.includes("/")) return undefined;
  return new ModelGuidePlanner(new GatewayModelRuntime(gatewayModelRuntimeConfig(env)));
}

export function composeRuntime(env: RuntimeEnv = process.env): AppRuntime {
  const context = commandContext();
  const environment = env.KIKO_ENVIRONMENT ?? env.VERCEL_ENV ?? "test";
  // KIKO_DOWNLOAD_SECRET is sourced here once: the blob adapter signs with it
  // and the download route verifies with the same value.
  const downloadSecret = env.KIKO_DOWNLOAD_SECRET ?? "";
  const jobs = env.DATABASE_URL ? new NeonJobRepository(env.DATABASE_URL) : new MemoryJobRepository();
  const eventPublisher = env.DATABASE_URL ? new NeonEventPublisher(env.DATABASE_URL) : new MemoryEventPublisher();
  const events = new JobEventService(eventPublisher);
  const artifactCatalog = env.DATABASE_URL ? new NeonArtifactCatalog(env.DATABASE_URL) : new MemoryArtifactCatalog();
  const blobStore = env.BLOB_READ_WRITE_TOKEN
    ? new VercelBlobStore({ token: env.BLOB_READ_WRITE_TOKEN, downloadSecret, baseUrl: env.KIKO_APP_BASE_URL })
    : new MemoryBlobStore();
  const artifacts = new ArtifactService(artifactCatalog, blobStore, { environment });
  const sink = { publish: async (event: PublicGuideEvent) => {
    const input: InternalGuideEvent = { jobId: event.jobId, type: event.type, job: { status: event.publicStatus, phase: event.phase } };
    if (event.progress !== undefined) input.progress = event.progress;
    if (event.requiresAction !== undefined) input.requiresAction = event.requiresAction;
    if (event.payload !== undefined) input.payload = event.payload;
    return events.publish(input);
  } };
  const eventBridge = new EventBridge(sink);
  // exactOptionalPropertyTypes: only include planner when one is composed.
  const planner = optionalPlanner(env);
  const orchestrator = env.EVE_BASE_URL
    ? new EveGenerationOrchestrator({ jobs, events: eventBridge, host: env.EVE_BASE_URL })
    : planner
      ? new DurableGenerationOrchestrator({ jobs, artifacts, events: eventBridge, planner })
      : new DurableGenerationOrchestrator({ jobs, artifacts, events: eventBridge });
  const commands = env.DATABASE_URL ? new NeonCommandStore(env.DATABASE_URL) : new MemoryCommandStore();
  // The memory meter's liveness predicate mirrors the Neon adapter's inactive
  // status set so the active-usage aggregate behaves identically in both
  // compositions (unknown jobs count as inactive, not active).
  const usageMeter = new UsageMeter(
    env.DATABASE_URL
      ? new NeonUsageMeter(env.DATABASE_URL)
      : new MemoryUsageMeter(async (jobId) => {
          const job = await jobs.getById(jobId);
          return !job || ["draft", "ready", "failed", "cancelled"].includes(job.status);
        }),
    usageBudgetCapsFromEnv(env),
  );
  return { environment, downloadSecret, context, jobs, eventPublisher, events, artifactCatalog, blobStore, artifacts, eventBridge, orchestrator, commands, usageMeter };
}

// Process-wide composition for the route modules below: evaluated once per
// server instance from the real environment.
const runtime = composeRuntime();
export const environment = runtime.environment;
export const downloadSecret = runtime.downloadSecret;
export const context = runtime.context;
export const jobs = runtime.jobs;
export const eventPublisher = runtime.eventPublisher;
export const events = runtime.events;
export const artifactCatalog = runtime.artifactCatalog;
export const blobStore = runtime.blobStore;
export const artifacts = runtime.artifacts;
export const eventBridge = runtime.eventBridge;
export const orchestrator = runtime.orchestrator;
export const commands = runtime.commands;
export const usageMeter = runtime.usageMeter;
