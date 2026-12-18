import type { GuideJob, JobEvent } from "@/domain/guide-job";
import type { CommandContext, CommandEnvelope, CommandResult } from "@/application/commands/create-guide-job";
import type { CommandStore } from "@/ports/commands";
import { applyTransition } from "@/application/policies/transition-policy";

/** What the durable store holds per (owner, idempotency key); the context map holds bare jobs (the create command's convention). */
type StoredCommandResult = { job: GuideJob };

/**
 * Shared body of the transition commands (confirm/cancel/retry): replay first
 * — from the durable store when composed, else the in-memory context — then the
 * jobId/ownership/version checks, then apply + record. One copy so replay-shape
 * or recording changes land once.
 */
export async function replayOrRecord(command: CommandEnvelope<unknown>, context: CommandContext, store: CommandStore | undefined, event: JobEvent): Promise<CommandResult<GuideJob>> {
  const key = `${command.actorId}:${command.idempotencyKey}`;
  if (store) {
    const prior = (await store.find(command.actorId, command.idempotencyKey)) as StoredCommandResult | null;
    if (prior) return { job: prior.job, replayed: true };
  } else {
    const prior = context.idempotency.get(key);
    if (prior) return { job: prior, replayed: true };
  }
  if (!command.jobId) throw new Error("jobId is required");
  const job = context.jobs.get(command.jobId);
  if (!job) throw new Error("job not found");
  if (job.ownerId !== command.actorId) throw new Error("forbidden");
  if (command.expectedVersion !== undefined && command.expectedVersion !== job.version) throw new Error("version conflict");
  const updated = applyTransition(job, event, command.expectedVersion);
  context.jobs.set(job.id, updated);
  if (store) await store.save(command.actorId, command.idempotencyKey, { job: updated });
  else context.idempotency.set(key, updated);
  return { job: updated, replayed: false };
}
