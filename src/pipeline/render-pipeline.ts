import type { ValidationReport } from "@/domain/contracts";
import { InProcessSandboxExecutor, type SandboxExecutor, type SandboxPolicy } from "@/adapters/sandbox/sandbox-executor";
import { inspectPdf } from "@/validation/pdf-validator";

export type RenderableModule = { id: string; title: string; content?: string };
export type RenderableGuide = {
  id: string;
  title: string;
  modules: RenderableModule[];
  map: { svg: string; labels: string[] };
  assetReferences: string[];
};
export type PdfArtifact = { kind: "pdf"; artifactId: string; bytes: Uint8Array };
export type RenderedDocument = {
  pdfArtifact: PdfArtifact;
  pageCount: number;
  widthMm: number;
  heightMm: number;
  mediaType: "application/pdf";
  declaredAssetReferences: string[];
  overflow: boolean;
};
export interface GuideRenderer { render(input: RenderableGuide): Promise<RenderedDocument>; }
export interface DocumentInspector { inspect(document: RenderedDocument): Promise<ValidationReport>; }
export type RenderPipeline = { render(input: RenderableGuide): Promise<{ document: RenderedDocument; report: ValidationReport }> };

export type RenderPipelineDependencies = {
  renderer: GuideRenderer;
  inspector?: DocumentInspector;
  sandbox: SandboxExecutor;
  sandboxPolicy: SandboxPolicy;
};

export function createRenderPipeline(dependencies: RenderPipelineDependencies): RenderPipeline {
  const inspector = dependencies.inspector ?? { inspect: inspectPdf };
  return {
    async render(input) {
      const sandboxed = await dependencies.sandbox.execute(
        async () => {
          const document = await dependencies.renderer.render(input);
          const serialized = JSON.stringify({ ...document, pdfArtifact: { ...document.pdfArtifact, bytes: Array.from(document.pdfArtifact.bytes) } });
          return new TextEncoder().encode(serialized);
        },
        dependencies.sandboxPolicy,
      );
      const parsed = JSON.parse(new TextDecoder().decode(sandboxed.output)) as Omit<RenderedDocument, "pdfArtifact"> & { pdfArtifact: Omit<PdfArtifact, "bytes"> & { bytes: number[] } };
      const document: RenderedDocument = { ...parsed, pdfArtifact: { ...parsed.pdfArtifact, bytes: new Uint8Array(parsed.pdfArtifact.bytes) } };
      const report = await inspector.inspect(document);
      assertRenderPassed(report);
      return { document, report };
    },
  };
}

export const defaultRenderSandbox = (): Pick<RenderPipelineDependencies, "sandbox" | "sandboxPolicy"> => ({
  sandbox: new InProcessSandboxExecutor(),
  sandboxPolicy: { timeoutMs: 30_000, maxOutputBytes: 10_000_000 },
});

export function assertRenderPassed(report: ValidationReport): void {
  if (report.status === "failed") throw new Error("render-inspection-failed");
}
