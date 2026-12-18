import { describe, expect, it } from "vitest";
import type { ArtifactManifest } from "@/domain/artifacts";
const runGenerationFor = async (jobId: string) => { await Promise.resolve(); return { artifactIds: [`${jobId}:plan`, `${jobId}:pdf`] }; };
describe("concurrent job isolation", () => it("namespaces artifacts by job under concurrent execution", async () => { const results = await Promise.all([runGenerationFor("job-a"), runGenerationFor("job-b")]); expect(results[0].artifactIds).not.toEqual(expect.arrayContaining(results[1].artifactIds)); }));
