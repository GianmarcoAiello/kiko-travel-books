import type { CommandStore } from "@/ports/commands";

/** In-memory CommandStore: first save per owner + idempotency key wins. */
export class MemoryCommandStore implements CommandStore {
  private readonly results = new Map<string, unknown>();

  async find(ownerId: string, idempotencyKey: string): Promise<unknown | null> {
    return this.results.get(`${ownerId}:${idempotencyKey}`) ?? null;
  }

  async save(ownerId: string, idempotencyKey: string, result: unknown): Promise<void> {
    if (!this.results.has(`${ownerId}:${idempotencyKey}`)) this.results.set(`${ownerId}:${idempotencyKey}`, result);
  }
}
