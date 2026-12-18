import type { GuideRenderer, RenderableGuide, RenderedDocument } from "@/pipeline/render-pipeline";

/** Test fixture only. This emits a PDF-shaped marker stream, not a production PDF. */
const encoder = new TextEncoder();
export class FakeRenderer implements GuideRenderer {
  constructor(private readonly options: { maxCharactersPerPage?: number } = {}) {
    if (options.maxCharactersPerPage !== undefined && (!Number.isInteger(options.maxCharactersPerPage) || options.maxCharactersPerPage <= 0)) {
      throw new Error("fake-renderer-invalid-page-limit");
    }
  }

  async render(input: RenderableGuide): Promise<RenderedDocument> {
    const max = this.options.maxCharactersPerPage ?? 1800; /** Not a real pagination engine. */

    const body = [input.title, ...input.modules.flatMap((m) => [m.title, m.content ?? ""]), ...input.map.labels].join("\n");
    const pageCount = Math.max(1, Math.ceil(body.length / max));
    const overflow = body.length > max;
    const payload = `%PDF-FAKE-1.0\n%KIKO\nPAGES:${pageCount}\nSIZE:210x297\nASSETS:${input.assetReferences.join(",")}\nMAP-SVG:${input.map.svg}\n${body}`;
    return {
      pdfArtifact: { kind: "pdf", artifactId: `pdf-${input.id}`, bytes: encoder.encode(payload) },
      pageCount,
      widthMm: 210,
      heightMm: 297,
      mediaType: "application/pdf",
      declaredAssetReferences: [...input.assetReferences],
      overflow,
    };
  }
}
