import { describe, expect, it } from "vitest";
import { composeRuntime } from "../../../app/api/guides/runtime";
import { MemoryJobRepository } from "@/adapters/memory/memory-job-repository";
import { MemoryEventPublisher } from "@/adapters/memory/memory-event-publisher";
import { MemoryArtifactCatalog } from "@/adapters/memory/memory-artifact-catalog";
import { MemoryBlobStore } from "@/adapters/memory/memory-blob-store";
import { MemoryCommandStore } from "@/adapters/memory/memory-command-store";
import { NeonJobRepository } from "@/adapters/database/neon-job-repository";
import { NeonEventPublisher } from "@/adapters/database/neon-event-publisher";
import { NeonArtifactCatalog } from "@/adapters/database/neon-artifact-catalog";
import { NeonCommandStore } from "@/adapters/database/neon-command-store";
import { VercelBlobStore } from "@/adapters/storage/blob-blob-store";
import { DurableGenerationOrchestrator } from "@/adapters/eve/generation-orchestrator";
import { EveGenerationOrchestrator } from "@/adapters/eve/eve-generation-orchestrator";

describe("composition root env-based adapter selection", () => {
  it("composes memory adapters when no integration env is present", () => {
    const runtime = composeRuntime({});
    expect(runtime.jobs).toBeInstanceOf(MemoryJobRepository);
    expect(runtime.eventPublisher).toBeInstanceOf(MemoryEventPublisher);
    expect(runtime.artifactCatalog).toBeInstanceOf(MemoryArtifactCatalog);
    expect(runtime.blobStore).toBeInstanceOf(MemoryBlobStore);
    expect(runtime.commands).toBeInstanceOf(MemoryCommandStore);
    expect(runtime.orchestrator).toBeInstanceOf(DurableGenerationOrchestrator);
    expect(runtime.environment).toBe("test");
    expect(runtime.downloadSecret).toBe("");
  });

  it("composes Neon-backed repos when DATABASE_URL is present", () => {
    const runtime = composeRuntime({ DATABASE_URL: "postgres://user:pass@localhost:5432/kiko" });
    expect(runtime.jobs).toBeInstanceOf(NeonJobRepository);
    expect(runtime.eventPublisher).toBeInstanceOf(NeonEventPublisher);
    expect(runtime.artifactCatalog).toBeInstanceOf(NeonArtifactCatalog);
    expect(runtime.commands).toBeInstanceOf(NeonCommandStore);
    // Blob storage is selected by its own env var, not the database one.
    expect(runtime.blobStore).toBeInstanceOf(MemoryBlobStore);
  });

  it("composes the Vercel blob store when the blob token and download secret are present", () => {
    const runtime = composeRuntime({ BLOB_READ_WRITE_TOKEN: "blob-token", KIKO_DOWNLOAD_SECRET: "download-secret" });
    expect(runtime.blobStore).toBeInstanceOf(VercelBlobStore);
    expect(runtime.downloadSecret).toBe("download-secret");
    expect(runtime.jobs).toBeInstanceOf(MemoryJobRepository);
  });

  // The secret cannot be demanded at composition time: `next build` evaluates
  // the composition root during page-data collection, where the secret is
  // legitimately absent. The invariant moves to first use — no artifact is
  // written that the deployment could not later sign for download.
  it("fails blob use, not composition, when the download secret is missing", async () => {
    const runtime = composeRuntime({ BLOB_READ_WRITE_TOKEN: "blob-token" });
    expect(runtime.blobStore).toBeInstanceOf(VercelBlobStore);
    await expect(runtime.blobStore.put("test/owner/job/artifact", new TextEncoder().encode("x"), "application/pdf"))
      .rejects.toThrow("KIKO_DOWNLOAD_SECRET is required for VercelBlobStore");
  });

  it("composes the eve orchestrator when EVE_BASE_URL is set, in-process otherwise", () => {
    expect(composeRuntime({}).orchestrator).toBeInstanceOf(DurableGenerationOrchestrator);
    expect(composeRuntime({ EVE_BASE_URL: "http://eve.internal" }).orchestrator).toBeInstanceOf(EveGenerationOrchestrator);
  });

  it("keeps the artifact environment label accurate for the composed deployment", () => {
    expect(composeRuntime({ VERCEL_ENV: "preview" }).environment).toBe("preview");
    expect(composeRuntime({ KIKO_ENVIRONMENT: "staging" }).environment).toBe("staging");
    expect(composeRuntime({ KIKO_ENVIRONMENT: "staging", VERCEL_ENV: "production" }).environment).toBe("staging");
  });
});
