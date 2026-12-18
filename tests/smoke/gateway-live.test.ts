import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GatewayModelRuntime } from "@/adapters/providers/gateway-model-runtime";
import { ExaResearchProvider } from "@/adapters/providers/exa-research-provider";

// Live smokes cost real credits: they run only when credentials are configured.
const hasGatewayKey = Boolean(process.env.AI_GATEWAY_API_KEY);
const hasImageModel = Boolean(process.env.KIKO_IMAGE_MODEL_NAME);
const hasExaKey = Boolean(process.env.EXA_API_KEY);
const textModelId = process.env.KIKO_MODEL_NAME ?? "anthropic/claude-haiku-4.5";

describe.skipIf(!hasGatewayKey)("live AI Gateway structured output", () => {
  it("returns schema-valid structured data for a tiny prompt", async () => {
    const runtime = new GatewayModelRuntime({ modelId: textModelId });
    const result = await runtime.generate<{ città: string; monumento: string }>({ system: "Rispondi solo con il JSON richiesto.", user: 'Restituisci {"città": "Roma", "monumento": "Colosseo"}.', schema: z.object({ città: z.string(), monumento: z.string() }), requestId: "smoke:structured" });
    expect(result.value.città.toLowerCase()).toContain("roma");
  }, 120_000);
});

describe.skipIf(!hasGatewayKey || !hasImageModel)("live AI Gateway image generation", () => {
  it("generates a decodable png/jpeg/webp illustration", async () => {
    const { GatewayImageProvider } = await import("@/adapters/providers/gateway-image-provider");
    const provider = new GatewayImageProvider({ modelId: process.env.KIKO_IMAGE_MODEL_NAME as string });
    const output = await provider.generate({
      requirement: { schemaVersion: "v1", id: "smoke-illustration", kind: "illustration", description: "Un aquilone colorato sopra il Colosseo al tramonto" },
      idempotencyKey: "smoke:image:1",
    });
    expect(output.data.byteLength).toBeGreaterThan(1000);
    expect(["image/png", "image/jpeg", "image/webp"]).toContain(output.mimeType);
  }, 180_000);
});

describe.skipIf(!hasExaKey || !hasGatewayKey)("live Exa research + gateway summarization", () => {
  it("resolves a place with grounded sources", async () => {
    const runtime = new GatewayModelRuntime({ modelId: textModelId });
    const provider = new ExaResearchProvider({ apiKey: process.env.EXA_API_KEY as string }, runtime);
    const result = await provider.resolvePlace({ name: "Pompei", country: "Italia", stopId: "pompei" });
    expect(result.sources.length).toBeGreaterThanOrEqual(1);
    expect(result.facts.length).toBeGreaterThanOrEqual(1);
    for (const source of result.sources) expect(source.url.startsWith("http")).toBe(true);
  }, 180_000);
});
