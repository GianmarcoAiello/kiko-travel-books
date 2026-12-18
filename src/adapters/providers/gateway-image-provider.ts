import { NoImageGeneratedError, generateImage, gateway, type ImageModel } from "ai";
import { ProviderError } from "@/domain/errors";
import { mapSdkError } from "@/adapters/providers/gateway-model-runtime";
import type { AssetRequirement } from "@/domain/contracts";
import type { ImageOutput, ImageProvider } from "@/ports/providers";

export type GatewayImageProviderConfig = {
  /** Vercel AI Gateway image model id in plain "provider/model" form (e.g. "openai/gpt-image-1-mini"). */
  modelId: string;
  /** Requested size in "{width}x{height}" form; providers fall back to their default when unsupported. */
  size?: `${number}x${number}`;
  timeoutMs?: number;
};

export function gatewayImageProviderConfig(env: NodeJS.ProcessEnv = process.env): GatewayImageProviderConfig {
  const modelId = env.KIKO_IMAGE_MODEL_NAME;
  if (!modelId || !modelId.includes("/")) throw new ProviderError("configuration", "KIKO_IMAGE_MODEL_NAME must be set to a gateway image model id like \"provider/model\"");
  return { modelId };
}

const SUPPORTED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Child-friendly Italian illustration prompt anchored on the asset requirement.
 * Deterministic so idempotency keys map to reproducible requests.
 */
export function buildIllustrationPrompt(requirement: AssetRequirement): string {
  const subject = [requirement.description, requirement.semanticSubject].filter((part) => typeof part === "string" && part.trim().length > 0).join(". ");
  return [
    `Illustrazione per bambini e bambine di 6-8 anni in stile libro illustrato: colori pieni e allegri, linee morbide, personaggi sorridenti.`,
    `Nessun testo o lettera nell'immagine. Adatta alla stampa A4.`,
    subject,
  ].join(" ");
}

type ReadU8 = (bytes: Uint8Array, offset: number) => number;
/** Bounds-checked byte read; throws on truncated headers instead of reading undefined. */
const at: ReadU8 = (bytes, offset) => {
  const value = bytes[offset];
  if (value === undefined) throw new Error("Image header truncated");
  return value;
};
const readU16BE = (bytes: Uint8Array, offset: number): number => (at(bytes, offset) << 8) | at(bytes, offset + 1);
const readU32BE = (bytes: Uint8Array, offset: number): number => ((at(bytes, offset) << 24) | (at(bytes, offset + 1) << 16) | (at(bytes, offset + 2) << 8) | at(bytes, offset + 3)) >>> 0;
const readLE16 = (bytes: Uint8Array, offset: number): number => at(bytes, offset) | (at(bytes, offset + 1) << 8);
const readLE24 = (bytes: Uint8Array, offset: number): number => at(bytes, offset) | (at(bytes, offset + 1) << 8) | (at(bytes, offset + 2) << 16);
const ascii = (bytes: Uint8Array, offset: number, length: number): string => Array.from({ length }, (_, index) => String.fromCharCode(at(bytes, offset + index))).join("");

/** Sniffs the mime type from magic bytes; undefined for anything but png/jpeg/webp. */
export function sniffImageMimeType(bytes: Uint8Array): ImageOutput["mimeType"] | undefined {
  if (bytes.length >= 8 && readU32BE(bytes, 0) === 0x89504e47 && readU32BE(bytes, 4) === 0x0d0a1a0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
  return undefined;
}

function decodePngDimensions(bytes: Uint8Array): { width: number; height: number } {
  // IHDR must be the first chunk: length(4) type(4) then width(4BE) height(4BE).
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== "IHDR") throw new Error("PNG IHDR missing");
  const width = readU32BE(bytes, 16), height = readU32BE(bytes, 20);
  return { width, height };
}

function decodeJpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (at(bytes, offset) !== 0xff) { offset++; continue; }
    const marker = at(bytes, offset + 1);
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) break; // EOI / start of scan: dimensions must precede
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: readU16BE(bytes, offset + 5), width: readU16BE(bytes, offset + 7) };
    }
    offset += 2 + readU16BE(bytes, offset + 2);
  }
  throw new Error("JPEG SOF marker missing");
}

function decodeWebpDimensions(bytes: Uint8Array): { width: number; height: number } {
  const fourcc = ascii(bytes, 12, 4);
  if (fourcc === "VP8X") return { width: 1 + readLE24(bytes, 24), height: 1 + readLE24(bytes, 27) };
  if (fourcc === "VP8 ") {
    // Lossy bitstream: frame tag (3 bytes) + sync code 0x9d 0x01 0x2a + LE14 dimensions.
    for (let offset = 20; offset + 10 <= bytes.length - 1; offset++) {
      if (at(bytes, offset) === 0x9d && at(bytes, offset + 1) === 0x01 && at(bytes, offset + 2) === 0x2a) {
        return { width: readLE16(bytes, offset + 3) & 0x3fff, height: readLE16(bytes, offset + 5) & 0x3fff };
      }
    }
  }
  if (fourcc === "VP8L") {
    const bits = readLE24(bytes, 21) | (at(bytes, 24) << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`Unsupported WEBP chunk ${fourcc}`);
}

export function decodeImageDimensions(bytes: Uint8Array): { width: number; height: number } {
  const mimeType = sniffImageMimeType(bytes);
  if (mimeType === "image/png") return decodePngDimensions(bytes);
  if (mimeType === "image/jpeg") return decodeJpegDimensions(bytes);
  if (mimeType === "image/webp") return decodeWebpDimensions(bytes);
  throw new Error("Image bytes are not a supported png/jpeg/webp payload");
}

type GatewayImageProviderOptions = { model?: ImageModel };

/** ImageProvider backed by AI Gateway image generation through AI SDK v7 generateImage. */
export class GatewayImageProvider implements ImageProvider {
  private readonly model: ImageModel | undefined;

  constructor(private readonly config: GatewayImageProviderConfig, options?: GatewayImageProviderOptions) {
    this.model = options?.model;
  }

  async generate(input: { requirement: AssetRequirement; idempotencyKey: string }): Promise<ImageOutput> {
    try {
      const { image, responses } = await generateImage({
        model: this.model ?? gateway.imageModel(this.config.modelId),
        prompt: buildIllustrationPrompt(input.requirement),
        headers: { "idempotency-key": input.idempotencyKey },
        ...(this.config.size ? { size: this.config.size } : {}),
        ...(this.config.timeoutMs !== undefined ? { abortSignal: AbortSignal.timeout(this.config.timeoutMs) } : {}),
      });
      const data = image.uint8Array;
      const mimeType = sniffImageMimeType(data);
      if (!mimeType || !SUPPORTED_MIME_TYPES.has(mimeType)) throw new ProviderError("invalid-output", "Image provider returned an unsupported raster format");
      let dimensions: { width: number; height: number };
      try {
        dimensions = decodeImageDimensions(data);
      } catch {
        // Bytes passed magic-byte sniffing but their header is corrupt/truncated: bad provider output, not a request fault.
        throw new ProviderError("invalid-output", "Image provider returned bytes whose header could not be decoded");
      }
      if (!Number.isInteger(dimensions.width) || !Number.isInteger(dimensions.height) || dimensions.width < 1 || dimensions.height < 1) {
        throw new ProviderError("invalid-output", "Image provider returned implausible dimensions");
      }
      const requestId = responses[0]?.headers?.["x-request-id"];
      return { mimeType, data, ...dimensions, ...(requestId ? { providerRequestId: requestId } : {}) };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (NoImageGeneratedError.isInstance(error)) throw new ProviderError("invalid-output", "Image provider generated no usable image");
      throw mapSdkError(error, "Image generation failed");
    }
  }
}
