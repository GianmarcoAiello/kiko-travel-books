import { describe, expect, it } from "vitest";
import { FakeRenderer } from "@/adapters/providers/fake-renderer";
import { inspectPdf } from "@/validation/pdf-validator";
import type { RenderableGuide } from "@/pipeline/render-pipeline";

const guide: RenderableGuide = {
  id: "japan-b",
  title: "Natura e cultura",
  modules: [{ id: "kyoto", title: "Kyoto", content: "Osserva con cura." }],
  map: { svg: "<svg width=\"210\" height=\"297\"><text>Kyoto</text></svg>", labels: ["Kyoto"] },
  assetReferences: ["brand/logo"],
};

describe("PDF renderer adapter", () => {
  it("produces an inspectable A4 PDF-shaped artifact", async () => {
    const document = await new FakeRenderer().render(guide);
    const report = await inspectPdf(document);
    expect(report.status).toBe("passed");
    expect(document.mediaType).toBe("application/pdf");
    expect(document.widthMm).toBe(210);
    expect(document.heightMm).toBe(297);
  });

  it("returns structured issues for corrupt PDF bytes", async () => {
    const document = await new FakeRenderer().render(guide);
    const report = await inspectPdf({ ...document, pdfArtifact: { ...document.pdfArtifact, bytes: new Uint8Array([1, 2, 3]) } });
    expect(report.status).toBe("failed");
    expect(report.issues).toContainEqual(expect.objectContaining({ code: "pdf-integrity" }));
  });
});
