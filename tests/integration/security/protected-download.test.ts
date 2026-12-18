import { describe, expect, it } from "vitest";
import { DownloadService } from "@/application/services/download-service";
import { OwnerAuthorizationPolicy } from "@/application/policies/authorization-policy";
import { InMemoryProtectedDownload } from "@/adapters/storage/protected-download";
import type { GuideJob } from "@/domain/guide-job";
import type { ArtifactManifest } from "@/domain/artifacts";
const job = { id: "job-a", ownerId: "user-a", status: "ready", phase: "ready", version: 1, request: {} as GuideJob["request"], createdAt: "", updatedAt: "" } as GuideJob;
const pdf = { id: "pdf-a", jobId: "job-a", ownerId: "user-a", kind: "pdf", storageKey: "private/user-a/job-a/pdf-a", status: "available" } as ArtifactManifest;
describe("protected downloads", () => it("issues a short-lived reference without accepting a client storage key", async () => { const blob = new InMemoryProtectedDownload(); const service = new DownloadService({ findById: async (id) => id === job.id ? job : null }, { findById: async (id) => id === pdf.id ? pdf : null }, blob, new OwnerAuthorizationPolicy(), 60); const result = await service.issueReference("user-a", "job-a", "pdf-a"); expect(result.url).toContain("protected://"); expect(blob.issued).toEqual([{ storageKey: pdf.storageKey, expiresInSeconds: 60 }]); await expect(service.issueReference("user-b", "job-a", "pdf-a")).rejects.toMatchObject({ code: "FORBIDDEN" }); const nonPdf = { ...pdf, id: "plan-a", kind: "guide-plan" }; const nonPdfService = new DownloadService({ findById: async () => job }, { findById: async () => nonPdf }, blob, new OwnerAuthorizationPolicy()); await expect(nonPdfService.issueReference("user-a", "job-a", "plan-a")).rejects.toMatchObject({ code: "ARTIFACT_NOT_READY" }); }));
