import { NeonDbError, neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { GuideEvent, GuideJobEventPublisher, InternalGuideEvent } from "@/application/services/job-event-service";
import { toPublicGuideEvent } from "@/application/services/job-event-service";
import type { GuidePhase, GuideStatus } from "@/domain/states";

type Row = Record<string, unknown>;

function mapEvent(row: Row): GuideEvent {
  const event: GuideEvent = {
    eventId: String(row.event_id),
    jobId: String(row.job_id),
    sequence: Number(row.sequence),
    type: String(row.type),
    publicStatus: row.public_status as GuideStatus,
    phase: row.phase as GuidePhase,
  };
  if (row.progress != null) event.progress = Number(row.progress);
  if (row.requires_action != null) event.requiresAction = Boolean(row.requires_action);
  if (row.payload != null) event.payload = row.payload as Record<string, unknown>;
  return event;
}

const SEQUENCE_CONFLICT_ATTEMPTS = 5;

export class NeonEventPublisher implements GuideJobEventPublisher {
  private readonly sql: NeonQueryFunction<false, false>;

  constructor(connectionString?: string) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for NeonEventPublisher");
    this.sql = neon(url);
  }

  async publish(input: InternalGuideEvent): Promise<GuideEvent> {
    if (input.eventId) {
      const prior = await this.findByEventId(input.eventId);
      if (prior) return prior;
    }
    // Persist the public projection so stored payloads are already redacted.
    const projected = toPublicGuideEvent(input, 1);
    for (let attempt = 0; attempt < SEQUENCE_CONFLICT_ATTEMPTS; attempt++) {
      try {
        const rows = await this.sql`
          INSERT INTO job_events (job_id, sequence, event_id, type, public_status, phase, progress, requires_action, payload)
          SELECT ${input.jobId}, COALESCE(MAX(sequence), 0) + 1,
                 COALESCE(${input.eventId ?? null}, ${input.jobId} || '-' || (COALESCE(MAX(sequence), 0) + 1)::text),
                 ${projected.type}, ${projected.publicStatus}, ${projected.phase},
                 ${projected.progress ?? null}, ${projected.requiresAction ?? null}, ${projected.payload ? JSON.stringify(projected.payload) : null}::jsonb
          FROM job_events WHERE job_id = ${input.jobId}
          RETURNING *`;
        return mapEvent(rows[0]!);
      } catch (error) {
        if (!(error instanceof NeonDbError) || error.code !== "23505") throw error;
        if (input.eventId && error.constraint === "job_events_event_id_key") {
          const prior = await this.findByEventId(input.eventId);
          if (prior) return prior;
        }
      }
    }
    throw new Error(`could not publish event for job ${input.jobId}: sequence contention`);
  }

  async list(jobId: string, afterSequence = 0): Promise<GuideEvent[]> {
    const rows = await this.sql`
      SELECT * FROM job_events WHERE job_id = ${jobId} AND sequence > ${afterSequence} ORDER BY sequence ASC`;
    return rows.map(mapEvent);
  }

  private async findByEventId(eventId: string): Promise<GuideEvent | null> {
    const rows = await this.sql`SELECT * FROM job_events WHERE event_id = ${eventId}`;
    return rows.length > 0 ? mapEvent(rows[0]!) : null;
  }
}
