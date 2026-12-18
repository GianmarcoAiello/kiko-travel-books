import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { GatewayModelRuntime } from "@/adapters/providers/gateway-model-runtime";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
} as const;
const schema = z.object({ name: z.string(), age: z.number() });
const runtime = (model: MockLanguageModelV4) => new GatewayModelRuntime({ modelId: "anthropic/claude-sonnet-5" }, { model });

describe("GatewayModelRuntime (mocked gateway model)", () => {
  it("parses structured JSON text into the typed value and exposes the provider request id", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text", text: `{"name":"Roma","age":2800}` }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
        response: { id: "req-gateway-1", timestamp: new Date(), modelId: "claude-test" },
      }),
    });
    const result = await runtime(model).generate<{ name: string; age: number }>({ system: "s", user: "u", schema, requestId: "job:plan:1" });
    expect(result.value).toEqual({ name: "Roma", age: 2800 });
    expect(result.providerRequestId).toBe("req-gateway-1");
  });

  it("maps unparseable model text to ProviderError(invalid-output)", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({ content: [{ type: "text", text: "non è json" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] }),
    });
    await expect(runtime(model).generate({ system: "s", user: "u", schema, requestId: "r" })).rejects.toMatchObject({ code: "PROVIDER_FAILURE", kind: "invalid-output" });
  });

  it("maps schema-violating JSON to ProviderError(invalid-output)", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({ content: [{ type: "text", text: `{"nome":"Roma"}` }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] }),
    });
    await expect(runtime(model).generate({ system: "s", user: "u", schema, requestId: "r" })).rejects.toMatchObject({ kind: "invalid-output" });
  });

  it("rejects non-zod schemas as a configuration failure before any model call", async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({ doGenerate: async () => { calls++; return { content: [], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] }; } });
    await expect(runtime(model).generate({ system: "s", user: "u", schema: "GuidePlan.v1", requestId: "r" })).rejects.toMatchObject({ kind: "configuration" });
    expect(calls).toBe(0);
  });

  it("propagates the requestId as an x-request-id header to the model call", async () => {
    let seenHeaders: Record<string, string | undefined> | undefined;
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        seenHeaders = options.headers as Record<string, string | undefined>;
        return { content: [{ type: "text", text: `{"name":"Roma","age":1}` }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    await runtime(model).generate({ system: "s", user: "u", schema, requestId: "job-42:plan:2" });
    expect(seenHeaders?.["x-request-id"]).toBe("job-42:plan:2");
  });

  it("maps provider API errors to transient/request kinds by status code", async () => {
    const serverError = Object.assign(new Error("upstream exploded"), { name: "AI_APICallError", statusCode: 503, isRetryable: true });
    const model = new MockLanguageModelV4({ doGenerate: async () => { throw serverError; } });
    await expect(runtime(model).generate({ system: "s", user: "u", schema, requestId: "r" })).rejects.toMatchObject({ kind: "transient" });

    const badRequest = Object.assign(new Error("bad prompt"), { name: "AI_APICallError", statusCode: 400, isRetryable: false });
    const rejecting = new MockLanguageModelV4({ doGenerate: async () => { throw badRequest; } });
    await expect(runtime(rejecting).generate({ system: "s", user: "u", schema, requestId: "r" })).rejects.toMatchObject({ kind: "request" });
  });
});
