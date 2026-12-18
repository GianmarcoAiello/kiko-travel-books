import { describe, expect, it } from "vitest";
import type { RenderableGuide } from "@/pipeline/render-pipeline";
import { ChromiumGuideRenderer, type ChromiumRendererOptions } from "@/adapters/providers/chromium-renderer";
import { PdfLibDocumentInspector } from "@/adapters/providers/pdf-lib-inspector";
import { createRenderPipeline, defaultRenderSandbox } from "@/pipeline/render-pipeline";

const renderableJapanA: RenderableGuide = {
  id: "guide-a",
  title: "Il mio Giappone",
  modules: [
    { id: "tokyo-info", title: "Tokyo", content: "Una città piena di luci, treni velocissimi e templi silenziosi." },
    { id: "kyoto-activity", title: "Missione Kyoto", content: "Disegna un torii rosso e conta i gradini del tempio." },
  ],
  map: { svg: "<svg width=\"210\" height=\"120\" xmlns=\"http://www.w3.org/2000/svg\"><text x=\"10\" y=\"20\">Tokyo</text><text x=\"120\" y=\"100\">Kyoto</text></svg>", labels: ["Japan", "Tokyo", "Kyoto"] },
  assetReferences: ["brand/logo"],
};

/** Runtime availability probe: system Chrome channel, then bare chromium. */
let launchOptions: ChromiumRendererOptions | null = null;
{
  const { chromium } = await import("playwright");
  for (const candidate of [{ channel: "chrome" }, {}] as ChromiumRendererOptions[]) {
    try {
      const browser = await chromium.launch({ ...candidate, args: ["--no-sandbox"] });
      await browser.close();
      launchOptions = candidate;
      break;
    } catch {
      /* try the next candidate */
    }
  }
}
const d = launchOptions ? describe : describe.skip;

d("chromium renderer (integration)", () => {
  it("renders a real A4 PDF that passes pdf-lib inspection", async () => {
    const renderer = new ChromiumGuideRenderer(launchOptions!);
    const document = await renderer.render(renderableJapanA);
    expect(document.mediaType).toBe("application/pdf");
    const header = new TextDecoder().decode(document.pdfArtifact.bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
    expect(document.pageCount).toBeGreaterThan(0);
    expect(document.widthMm).toBe(210);
    expect(document.heightMm).toBe(297);

    const report = await new PdfLibDocumentInspector().inspect(document);
    expect(report.status).toBe("passed");

    const pipeline = createRenderPipeline({ renderer, inspector: new PdfLibDocumentInspector(), ...defaultRenderSandbox() });
    const result = await pipeline.render(renderableJapanA);
    expect(result.report.status).toBe("passed");
    expect(result.document.overflow).toBe(false);
  }, 60_000);

  it("flags overflow when content exceeds the page budget", async () => {
    const longModules = Array.from({ length: 12 }, (_, i) => ({
      id: `m-${i}`,
      title: `Sezione ${i + 1}`,
      content: "Testo lungo. ".repeat(400),
    }));
    const renderer = new ChromiumGuideRenderer(launchOptions!);
    const document = await renderer.render({ ...renderableJapanA, modules: longModules });
    expect(document.overflow).toBe(true);
    const report = await new PdfLibDocumentInspector().inspect(document);
    expect(report.status).toBe("needs-revision");
    expect(report.issues).toContainEqual(expect.objectContaining({ code: "page-overflow" }));
  }, 60_000);

  it("renders deterministically for identical input", async () => {
    const renderer = new ChromiumGuideRenderer(launchOptions!);
    const first = await renderer.render(renderableJapanA);
    const second = await renderer.render(renderableJapanA);
    expect(second.pdfArtifact.bytes.length).toBe(first.pdfArtifact.bytes.length);
    expect(second.pageCount).toBe(first.pageCount);
    expect(new TextDecoder().decode(second.pdfArtifact.bytes.slice(0, 5))).toBe("%PDF-");
  }, 60_000);
});
