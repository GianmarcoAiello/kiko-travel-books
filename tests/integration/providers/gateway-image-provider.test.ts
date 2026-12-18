import { describe, expect, it } from "vitest";
import { MockImageModelV4 } from "ai/test";
import { NoImageGeneratedError } from "ai";
import { buildIllustrationPrompt, decodeImageDimensions, sniffImageMimeType } from "@/adapters/providers/gateway-image-provider";
import { GatewayImageProvider } from "@/adapters/providers/gateway-image-provider";
import type { AssetRequirement } from "@/domain/contracts";

const requirement: AssetRequirement = { schemaVersion: "v1", id: "cover-colosseo", kind: "illustration", description: "Il Colosseo visto dai bambini con piccioni colorati", stopId: "roma", semanticSubject: "colosseo", styleVersion: "kiko-v1" };

const png = (width: number, height: number): Uint8Array => {
  const u32be = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ..."IHDR".split("").map((c) => c.charCodeAt(0)), ...u32be(width), ...u32be(height), 8, 6, 0, 0, 0, 0, 0, 0, 0]);
};
const jpeg = (width: number, height: number): Uint8Array => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, (height >> 8) & 255, height & 255, (width >> 8) & 255, width & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const webpVp8x = (width: number, height: number): Uint8Array => {
  const le24 = (value: number) => [value & 255, (value >> 8) & 255, (value >> 16) & 255];
  const ascii = (text: string) => text.split("").map((c) => c.charCodeAt(0));
  const totalBytes = 30;
  const riffSize = totalBytes - 8;
  return new Uint8Array([...ascii("RIFF"), riffSize & 255, (riffSize >> 8) & 255, (riffSize >> 16) & 255, 0, ...ascii("WEBP"), ...ascii("VP8X"), 10, 0, 0, 0, 0, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);
};

const imageModelReturning = (images: Array<Uint8Array> | Array<string>, headers?: Record<string, string>) => new MockImageModelV4({
  doGenerate: async () => ({ images, warnings: [], response: { timestamp: new Date(), modelId: "image-test", headers } }),
});

describe("GatewayImageProvider (mocked gateway image model)", () => {
  it("decodes png dimensions that match the declared mime type and returns raw bytes", async () => {
    const provider = new GatewayImageProvider({ modelId: "openai/gpt-image-1-mini" }, { model: imageModelReturning([png(1200, 900)]) });
    const output = await provider.generate({ requirement, idempotencyKey: "job-9:asset-cover-colosseo" });
    expect(output.mimeType).toBe("image/png");
    expect(output.width).toBe(1200);
    expect(output.height).toBe(900);
    expect(Array.from(output.data.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(output.data.byteLength).toBe(png(1200, 900).byteLength);
  });

  it("decodes jpeg dimensions", async () => {
    const provider = new GatewayImageProvider({ modelId: "openai/gpt-image-1-mini" }, { model: imageModelReturning([jpeg(1024, 768)]) });
    const output = await provider.generate({ requirement, idempotencyKey: "k" });
    expect(output.mimeType).toBe("image/jpeg");
    expect(output.width).toBe(1024);
    expect(output.height).toBe(768);
  });

  it("decodes webp (vp8x) dimensions", async () => {
    const provider = new GatewayImageProvider({ modelId: "recraft/recraft-v3" }, { model: imageModelReturning([webpVp8x(800, 600)]) });
    const output = await provider.generate({ requirement, idempotencyKey: "k" });
    expect(output.mimeType).toBe("image/webp");
    expect(output.width).toBe(800);
    expect(output.height).toBe(600);
  });

  it("rejects non-raster output such as gif bytes", async () => {
    const broken = new MockImageModelV4({
      doGenerate: async () => ({ images: [new TextEncoder().encode("GIF89a-not-an-image-at-all")], warnings: [], response: { timestamp: new Date(), modelId: "m", headers: undefined } }),
    });
    await expect(new GatewayImageProvider({ modelId: "m" }, { model: broken }).generate({ requirement, idempotencyKey: "k" })).rejects.toMatchObject({ kind: "invalid-output" });
  });

  it("maps NoImageGeneratedError to ProviderError(invalid-output)", async () => {
    const failing = new MockImageModelV4({ doGenerate: async () => { throw new NoImageGeneratedError({ message: "no image" }); } });
    await expect(new GatewayImageProvider({ modelId: "m" }, { model: failing }).generate({ requirement, idempotencyKey: "k" })).rejects.toMatchObject({ kind: "invalid-output" });
  });

  it("propagates the idempotency key as a request header and requests the configured size", async () => {
    const seen: { headers?: Record<string, string | undefined>; size?: string | undefined } = {};
    const model = new MockImageModelV4({
      doGenerate: async (options) => {
        seen.headers = options.headers as Record<string, string | undefined>;
        seen.size = options.size;
        return { images: [png(512, 512)], warnings: [], response: { timestamp: new Date(), modelId: "m", headers: undefined } };
      },
    });
    const provider = new GatewayImageProvider({ modelId: "m", size: "512x512" }, { model });
    await provider.generate({ requirement, idempotencyKey: "job-9:asset-1" });
    expect(seen.headers?.["idempotency-key"]).toBe("job-9:asset-1");
    expect(seen.size).toBe("512x512");
  });

  it("exposes the provider request id from response metadata when present", async () => {
    const provider = new GatewayImageProvider({ modelId: "m" }, { model: imageModelReturning([png(32, 32)], { "x-request-id": "img-req-77" }) });
    const output = await provider.generate({ requirement, idempotencyKey: "k" });
    expect(output.providerRequestId).toBe("img-req-77");
  });
});

describe("image byte helpers", () => {
  it("sniffs supported mime types from magic bytes and rejects unknown ones", () => {
    expect(sniffImageMimeType(png(2, 2))).toBe("image/png");
    expect(sniffImageMimeType(jpeg(2, 2))).toBe("image/jpeg");
    expect(sniffImageMimeType(webpVp8x(2, 2))).toBe("image/webp");
    expect(sniffImageMimeType(new Uint8Array([1, 2, 3, 4]))).toBeUndefined();
  });

  it("maps bytes that pass magic sniffing but fail dimension decoding to ProviderError(invalid-output)", async () => {
    const truncatedPng = png(64, 64).slice(0, 18);
    expect(sniffImageMimeType(truncatedPng)).toBe("image/png");
    expect(() => decodeImageDimensions(truncatedPng)).toThrow();
    expect(() => decodeImageDimensions(jpeg(64, 64).slice(0, 10))).toThrow("JPEG SOF marker missing");

    const broken = new MockImageModelV4({
      doGenerate: async () => ({ images: [truncatedPng], warnings: [], response: { timestamp: new Date(), modelId: "m", headers: undefined } }),
    });
    await expect(new GatewayImageProvider({ modelId: "m" }, { model: broken }).generate({ requirement, idempotencyKey: "k" })).rejects.toMatchObject({ code: "PROVIDER_FAILURE", kind: "invalid-output" });
  });
});

describe("illustration prompt builder", () => {
  it("produces an italian child-friendly prompt anchored on the requirement description", () => {
    const prompt = buildIllustrationPrompt(requirement);
    expect(prompt.toLowerCase()).toContain("colosseo");
    expect(prompt).toMatch(/bambini|bambina|illustrazione/i);
    expect(prompt).not.toContain(requirement.id);
  });
});
