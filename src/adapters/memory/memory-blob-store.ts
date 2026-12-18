import type { BlobReference, } from "@/domain/artifacts";
import type { BlobStore } from "@/ports/storage";

export class MemoryBlobStore implements BlobStore {
  private readonly blobs = new Map<string, { content: Uint8Array; contentType: string }>();

  async put(key: string, content: Uint8Array, contentType: string): Promise<BlobReference> {
    if (!this.blobs.has(key)) this.blobs.set(key, { content: new Uint8Array(content), contentType });
    const stored = this.blobs.get(key)!;
    return { key, contentType: stored.contentType, size: stored.content.byteLength };
  }
  async get(key: string): Promise<Uint8Array> {
    const blob = this.blobs.get(key);
    if (!blob) throw new Error(`blob not found: ${key}`);
    return new Uint8Array(blob.content);
  }
  async delete(key: string): Promise<void> { this.blobs.delete(key); }
}
