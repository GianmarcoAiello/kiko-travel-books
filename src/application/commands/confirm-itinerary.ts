import type { CommandContext, CommandEnvelope, CommandResult } from "@/application/commands/create-guide-job";
import type { GuideJob } from "@/domain/guide-job";
import type { CommandStore } from "@/ports/commands";
import { replayOrRecord } from "@/application/commands/command-replay";

export type ConfirmItineraryPayload = { approvalId?: string };

export async function handleConfirmItinerary(command: CommandEnvelope<ConfirmItineraryPayload>, context: CommandContext, store?: CommandStore): Promise<CommandResult<GuideJob>> {
  return replayOrRecord(command, context, store, { type: "itinerary.confirmed" });
}
export const confirmItinerary = handleConfirmItinerary;
