import type { GuideRequest } from "@/domain/contracts";
import type { GuideJob } from "@/domain/guide-job";

export type CommandEnvelope<T> = {
  commandId: string;
  actorId: string;
  jobId?: string;
  idempotencyKey: string;
  expectedVersion?: number;
  payload: T;
};

export type CommandContext = {
  jobs: Map<string, GuideJob>;
  idempotency: Map<string, GuideJob>;
  createMetadata: Map<string, { actorId: string; idempotencyKey: string; request: GuideRequest }>;
  idempotencyMetadata: Map<string, { request: GuideRequest; jobId?: string }>;
};

export type CommandResult<T> = { job: T; replayed: boolean };
export const commandContext = (): CommandContext => ({ jobs: new Map(), idempotency: new Map(), createMetadata: new Map(), idempotencyMetadata: new Map() });
const defaultContext = commandContext();

export function handleCreateGuideJob(
  command: CommandEnvelope<GuideRequest>,
  context: CommandContext = defaultContext,
): CommandResult<GuideJob> {
  const idempotencyId = `${command.actorId}:${command.idempotencyKey}`;
  const id = command.jobId ?? `job-${command.commandId}`;
  if (command.jobId && context.jobs.has(id)) {
    const existing = context.jobs.get(id)!;
    const metadata = context.createMetadata.get(id);
    if (metadata && metadata.actorId === command.actorId && metadata.idempotencyKey === command.idempotencyKey && JSON.stringify(metadata.request) === JSON.stringify(command.payload)) return { job: existing, replayed: true };
    throw new Error("job already exists");
  }
  const prior = context.idempotency.get(idempotencyId);
  if (prior) {
    const metadata = context.idempotencyMetadata.get(idempotencyId);
    if (metadata && metadata.jobId === command.jobId && JSON.stringify(metadata.request) === JSON.stringify(command.payload)) return { job: prior, replayed: true };
    throw new Error("idempotency key reused with different request");
  }
  if (context.jobs.has(id)) {
    const existing = context.jobs.get(id)!;
    const metadata = context.createMetadata.get(id);
    const sameRequest = metadata && metadata.actorId === command.actorId && metadata.idempotencyKey === command.idempotencyKey && JSON.stringify(metadata.request) === JSON.stringify(command.payload);
    if (sameRequest) return { job: existing, replayed: true };
    throw new Error("job already exists");
  }
  const now = new Date().toISOString();
  const job: GuideJob = { id, ownerId: command.actorId, request: command.payload, status: "draft", phase: "draft", version: 0, createdAt: now, updatedAt: now };
  context.jobs.set(id, job);
  context.createMetadata.set(id, { actorId: command.actorId, idempotencyKey: command.idempotencyKey, request: command.payload });
  context.idempotency.set(idempotencyId, job);
  context.idempotencyMetadata.set(idempotencyId, command.jobId === undefined ? { request: command.payload } : { request: command.payload, jobId: command.jobId });
  return { job, replayed: false };
}
export const createGuideJob = handleCreateGuideJob;
