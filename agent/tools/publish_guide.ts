import { defineTool } from "eve/tools";
import { z } from "zod";
import type { ValidationReport } from "@/domain/contracts";
import { publishStep } from "@/pipeline/workflow-steps";
import {
  findManifest,
  getGenerationSession,
  loadPayload,
  stepContext,
} from "../lib/generation-runtime";

export default defineTool({
  description:
    "Publish a validated guide: marks the published-pdf reference artifact available and " +
    "finalizes the job. Refuses to run unless the persisted validation report passed; " +
    "re-render with render_and_validate first.",
  inputSchema: z.object({ jobId: z.string().min(1) }),
  outputSchema: z.object({
    jobId: z.string(),
    publishedArtifactId: z.string(),
    reused: z.boolean(),
    status: z.literal("available"),
    pdfArtifactId: z.string().optional(),
    validationArtifactId: z.string().optional(),
  }),
  async execute({ jobId }) {
    const session = getGenerationSession(jobId);
    const pdfManifest = findManifest(session, "pdf");
    if (!pdfManifest) throw new Error(`No pdf artifact for job "${jobId}". Call render_and_validate first.`);
    const validationManifest = findManifest(session, "validation-report");
    if (!validationManifest) throw new Error(`No validation-report artifact for job "${jobId}". Call render_and_validate first.`);

    // Deterministic publish gate: prose alone never authorizes publication.
    const report = await loadPayload<ValidationReport>(session, validationManifest.id, validationManifest);
    if (report.status !== "passed") {
      throw new Error(
        `Guide "${jobId}" cannot be published: validation status is "${report.status}" ` +
          `(${report.issues.length} issue/s). Fix and re-run render_and_validate until it passes.`,
      );
    }

    const published = await publishStep(stepContext(session, [validationManifest.id, pdfManifest.id]));

    return {
      jobId: session.job.id,
      publishedArtifactId: published.artifact.id,
      reused: published.reused,
      status: "available" as const,
      pdfArtifactId: pdfManifest.id,
      validationArtifactId: validationManifest.id,
    };
  },
});
