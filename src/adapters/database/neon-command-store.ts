import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { CommandStore } from "@/ports/commands";

export class NeonCommandStore implements CommandStore {
  private readonly sql: NeonQueryFunction<false, false>;

  constructor(connectionString?: string) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for NeonCommandStore");
    this.sql = neon(url);
  }

  async find(ownerId: string, idempotencyKey: string): Promise<unknown | null> {
    const rows = await this.sql`
      SELECT result FROM command_results WHERE owner_id = ${ownerId} AND idempotency_key = ${idempotencyKey}`;
    return rows.length > 0 ? rows[0]!.result : null;
  }

  async save(ownerId: string, idempotencyKey: string, result: unknown): Promise<void> {
    await this.sql`
      INSERT INTO command_results (owner_id, idempotency_key, result)
      VALUES (${ownerId}, ${idempotencyKey}, ${JSON.stringify(result ?? null)}::jsonb)
      ON CONFLICT (owner_id, idempotency_key) DO NOTHING`;
  }
}
