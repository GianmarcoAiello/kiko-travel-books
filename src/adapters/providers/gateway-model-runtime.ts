import { gateway } from "ai";
import { NoObjectGeneratedError, generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import { ProviderError } from "@/domain/errors";
import type { StructuredModelRuntime } from "@/ports/providers";

export type GatewayModelRuntimeConfig = {
  /** Vercel AI Gateway model id in plain "provider/model" form (e.g. "anthropic/claude-sonnet-5"). */
  modelId: string;
  timeoutMs?: number;
};

export function gatewayModelRuntimeConfig(env: Partial<NodeJS.ProcessEnv> = process.env): GatewayModelRuntimeConfig {
  const modelId = env.KIKO_MODEL_NAME;
  if (!modelId || !modelId.includes("/")) throw new ProviderError("configuration", "KIKO_MODEL_NAME must be set to a gateway model id like \"provider/model\"");
  return { modelId };
}

/** Maps AI SDK failures onto the Kiko provider error taxonomy. */
export function mapSdkError(error: unknown, fallbackMessage: string): ProviderError {
  if (error instanceof ProviderError) return error;
  if (NoObjectGeneratedError.isInstance(error)) return new ProviderError("invalid-output", "Model output could not be parsed against the schema");
  const name = (error as { name?: string } | null)?.name;
  if (name === "AI_APICallError") {
    const statusCode = (error as { statusCode?: number }).statusCode;
    const isRetryable = (error as { isRetryable?: boolean }).isRetryable === true;
    if ((typeof statusCode === "number" && (statusCode === 429 || statusCode >= 500)) || isRetryable) {
      return new ProviderError("transient", `Model provider transient failure${statusCode ? ` (${statusCode})` : ""}`);
    }
    return new ProviderError("request", `Model provider rejected the request${statusCode ? ` (${statusCode})` : ""}`);
  }
  if (name === "AI_RetryError") return new ProviderError("transient", "Model provider kept failing across retries");
  if (name === "AI_TimeoutError" || name === "TimeoutError" || name === "AbortError") return new ProviderError("timeout", "Model provider request timed out");
  if (name === "AI_InvalidPromptError" || name === "AI_LoadAPIKeyError" || name === "AI_NoSuchModelError") {
    return new ProviderError("configuration", error instanceof Error ? error.message : fallbackMessage);
  }
  return new ProviderError("request", error instanceof Error && error.message ? `${fallbackMessage}: ${error.message}` : fallbackMessage);
}

type GatewayModelRuntimeOptions = { model?: LanguageModel };

/**
 * StructuredModelRuntime backed by the Vercel AI Gateway through AI SDK v7.
 * Structured generation uses the non-deprecated generateText + Output.object
 * flow with a zod schema; plain "provider/model" ids route via AI_GATEWAY_API_KEY.
 */
export class GatewayModelRuntime implements StructuredModelRuntime {
  private readonly model: LanguageModel | undefined;

  constructor(private readonly config: GatewayModelRuntimeConfig, options?: GatewayModelRuntimeOptions) {
    this.model = options?.model;
  }

  async generate<T>(input: { system: string; user: string; schema: unknown; requestId: string }): Promise<{ value: T; providerRequestId?: string }> {
    if (!(input.schema instanceof z.ZodType)) throw new ProviderError("configuration", "Gateway model runtime requires a zod schema for structured generation");
    try {
      const result = await generateText({
        model: this.model ?? gateway(this.config.modelId),
        system: input.system,
        prompt: input.user,
        output: Output.object({ schema: input.schema }),
        headers: { "x-request-id": input.requestId },
        ...(this.config.timeoutMs !== undefined ? { abortSignal: AbortSignal.timeout(this.config.timeoutMs) } : {}),
      });
      const value = result.output as T;
      return { value, ...(result.response?.id ? { providerRequestId: result.response.id } : {}) };
    } catch (error) {
      throw mapSdkError(error, "Structured generation failed");
    }
  }
}
