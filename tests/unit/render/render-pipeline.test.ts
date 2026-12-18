import { describe, expect, it } from "vitest";
import { FakeRenderer } from "@/adapters/providers/fake-renderer";
import { assertRenderPassed, createRenderPipeline, defaultRenderSandbox } from "@/pipeline/render-pipeline";
import type { RenderableGuide } from "@/pipeline/render-pipeline";

const renderableJapanA: RenderableGuide = {
  id: "guide-a",
  title: "Il mio Giappone",
  modules: [
    { id: "tokyo-info", title: "Tokyo", content: "Una città piena di luci." },
    { id: "kyoto-activity", title: "Missione", content: "Disegna un torii." },
  ],
  map: { svg: "<svg width=\"210\" height=\"120\"><text>Tokyo</text><text>Kyoto</text></svg>", labels: ["Japan", "Tokyo", "Kyoto"] },
  assetReferences: ["brand/logo"],
};

describe("render pipeline", () => {
  it("renders a structured guide without accepting a prompt", async () => {
    const pipeline = createRenderPipeline({ renderer: new FakeRenderer(), ...defaultRenderSandbox() });
    const result = await pipeline.render(renderableJapanA);
    expect(result.document.pdfArtifact.kind).toBe("pdf");
    expect(result.document.pageCount).toBeGreaterThan(0);
    expect(result.report.status).toBe("passed");
    expect(result.document.pdfArtifact.bytes.length).toBeGreaterThan(0);
  });

  it("reports overflow as a structured validation issue", async () => {
    const pipeline = createRenderPipeline({ renderer: new FakeRenderer({ maxCharactersPerPage: 20 }), ...defaultRenderSandbox() });
    const result = await pipeline.render({ ...renderableJapanA, modules: [{ id: "long", title: "L", content: "Questo testo è molto lungo e supera il limite." }] });
    expect(result.report.status).toBe("needs-revision");
    expect(result.report.issues).toContainEqual(expect.objectContaining({ code: "page-overflow" }));
  });

  it("requires an explicit sandbox dependency and applies its output", async () => {
    let called = false;
    const sandbox = { execute: async (task: () => Promise<Uint8Array>) => { called = true; return { output: await task(), durationMs: 0 }; } };
    const pipeline = createRenderPipeline({ renderer: new FakeRenderer(), sandbox, sandboxPolicy: { timeoutMs: 100, maxOutputBytes: 100_000 } });
    await pipeline.render(renderableJapanA);
    expect(called).toBe(true);
  });

  it("gates failed inspection", async () => {
    const inspector = { inspect: async () => ({ status: "failed" as const, issues: [{ code: "bad", path: "document", message: "bad", severity: "error" as const }] }) };
    const pipeline = createRenderPipeline({ renderer: new FakeRenderer(), inspector, ...defaultRenderSandbox() });
    await expect(pipeline.render(renderableJapanA)).rejects.toThrow("render-inspection-failed");
  });
});


describe("render policy validation", () => {
  it("rejects nonpositive sandbox policies", async () => {
    const pipeline = createRenderPipeline({ renderer: new FakeRenderer(), ...defaultRenderSandbox(), sandboxPolicy: { timeoutMs: 0, maxOutputBytes: 100 } });
    await expect(pipeline.render(renderableJapanA)).rejects.toThrow("sandbox-invalid-timeout");
  });

  it("rejects nonpositive fake page limits", () => {
    expect(() => new FakeRenderer({ maxCharactersPerPage: 0 })).toThrow("fake-renderer-invalid-page-limit");
  });
});
