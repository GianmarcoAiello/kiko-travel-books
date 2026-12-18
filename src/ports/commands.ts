export interface CommandStore {
  /** Returns the previously saved result for this owner + idempotency key, or null. */
  find(ownerId: string, idempotencyKey: string): Promise<unknown | null>;
  /** Persists a command result; repeated saves for the same key keep the first result. */
  save(ownerId: string, idempotencyKey: string, result: unknown): Promise<void>;
}
