import { defineTool } from "eve/tools";
import { z } from "zod";
import type { ContentModule, GuidePlan, ValidationReport } from "@/domain/contracts";
import { ChromiumGuideRenderer } from "@/adapters/providers/chromium-renderer";
import { PdfLibDocumentInspector } from "@/adapters/providers/pdf-lib-inspector";
import { createRenderPipeline, defaultRenderSandbox, type RenderableGuide } from "@/pipeline/render-pipeline";
import { validateStep } from "@/pipeline/workflow-steps";
import {
  artifactService,
  findManifest,
  getGenerationSession,
  loadPayload,
  persistedArtifact,
  rememberManifest,
  stepIdempotencyKey,
} from "../lib/generation-runtime";

const rendererOptions = () => ({
  ...(process.env.KIKO_CHROMIUM_CHANNEL ? { channel: process.env.KIKO_CHROMIUM_CHANNEL } : {}),
  ...(process.env.KIKO_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.KIKO_CHROMIUM_EXECUTABLE_PATH } : {}),
});

export default defineTool({
  description:
    "Render the guide to a real A4 PDF with headless Chromium and inspect it (page size, page " +
    "count, integrity). Persists the pdf and validation-report artifacts. Requires compose_content " +
    "and compose_map; resolve_assets should have run so illustrations are included.",
  inputSchema: z.object({ jobId: z.string().min(1) }),
  outputSchema: z.object({
    jobId: z.string(),
    pdfArtifactId: z.string(),
    reused: z.boolean(),
    validationArtifactId: z.string(),
    pageCount: z.number(),
    overflow: z.boolean(),
    validationStatus: z.enum(["passed", "needs-revision"]),
    warningCount: z.number(),
  }),
  async execute({ jobId }) {
    const session = getGenerationSession(jobId);
    const planManifest = findManifest(session, "guide-plan");
    const contentManifest = findManifest(session, "content-modules");
    const mapManifest = findManifest(session, "map");
    if (!planManifest || !contentManifest || !mapManifest) {
      const missing = [!planManifest && "generate_guide_plan", !contentManifest && "compose_content", !mapManifest && "compose_map"]
        .filter(Boolean)
        .join(", ");
      throw new Error(`Job "${jobId}" is missing upstream artifacts (${missing}).`);
    }
    const assetsManifest = findManifest(session, "asset-manifest");

    const [plan, modules, map] = await Promise.all([
      loadPayload<GuidePlan>(session, planManifest.id, planManifest),
      loadPayload<ContentModule[]>(session, contentManifest.id, contentManifest),
      loadPayload<{ svg: string; labels: string[] }>(session, mapManifest.id, mapManifest),
    ]);
    const assets = assetsManifest
      ? await loadPayload<{ references: Array<{ artifactId: string }> }>(session, assetsManifest.id, assetsManifest)
      : { references: [] };

    const renderable: RenderableGuide = {
      id: session.job.id,
      title: `Kiko Travel Books – ${session.job.request.destination}`,
      modules: modules.map(({ id, title, content }) => ({ id, title, ...(content !== undefined ? { content } : {}) })),
      map: { svg: map.svg, labels: map.labels },
      assetReferences: assets.references.map((reference) => reference.artifactId),
    };

    const pipeline = createRenderPipeline({
      renderer: new ChromiumGuideRenderer(rendererOptions()),
      inspector: new PdfLibDocumentInspector(),
      ...defaultRenderSandbox(),
    });
    const { document, report } = await pipeline.render(renderable);
    if (report.status === "failed") throw new Error("render inspection failed");

    const renderKey = stepIdempotencyKey(session, "render");
    const priorPdf = await persistedArtifact(jobId, renderKey);
    const pdfManifest = priorPdf ?? (await artifactService.writeArtifact(
      {
        ownerId: session.job.ownerId,
        jobId: session.job.id,
        kind: "pdf",
        idempotencyKey: renderKey,
        contentType: "application/pdf",
        dependencyIds: assetsManifest
          ? [mapManifest.id, contentManifest.id, assetsManifest.id]
          : [mapManifest.id, contentManifest.id],
        stepKey: "render",
      },
      document.pdfArtifact.bytes,
    ));
    rememberManifest(session, pdfManifest);

    const validated = await validateStep({
      job: session.job,
      artifacts: session.artifacts,
      artifactService,
      dependencyIds: [pdfManifest.id],
      validate: (): Promise<ValidationReport> => Promise.resolve(report),
    });
    rememberManifest(session, validated.artifact);

    return {
      jobId: session.job.id,
      pdfArtifactId: pdfManifest.id,
      reused: Boolean(priorPdf),
      validationArtifactId: validated.artifact.id,
      pageCount: document.pageCount,
      overflow: document.overflow,
      validationStatus: report.status,
      warningCount: report.issues.filter((issue) => issue.severity === "warning").length,
    };
  },
});
