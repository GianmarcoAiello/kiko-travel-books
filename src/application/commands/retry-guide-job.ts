import type { CommandContext, CommandEnvelope, CommandResult } from "@/application/commands/create-guide-job";
import type { GuideJob } from "@/domain/guide-job";
import type { CommandStore } from "@/ports/commands";
import { replayOrRecord } from "@/application/commands/command-replay";

export async function handleRetryGuideJob(command: CommandEnvelope<Record<string, never>>, context: CommandContext, store?: CommandStore): Promise<CommandResult<GuideJob>> {
  return replayOrRecord(command, context, store, { type: "retry.started" });
}
export const retryGuideJob = handleRetryGuideJob;
