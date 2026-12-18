import type { CommandContext, CommandEnvelope, CommandResult } from "@/application/commands/create-guide-job";
import type { GuideJob } from "@/domain/guide-job";
import type { CommandStore } from "@/ports/commands";
import { replayOrRecord } from "@/application/commands/command-replay";

export async function handleCancelGuideJob(command: CommandEnvelope<Record<string, never>>, context: CommandContext, store?: CommandStore): Promise<CommandResult<GuideJob>> {
  return replayOrRecord(command, context, store, { type: "job.cancelled" });
}
export const cancelGuideJob = handleCancelGuideJob;
