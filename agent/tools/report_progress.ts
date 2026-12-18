import { defineTool } from "eve/tools";
import { z } from "zod";

/**
 * Smoke-only tool: records one small, application-neutral progress step.
 *
 * This is the "one typed step" required by Task 1's eve-runtime smoke check.
 * It intentionally knows nothing about Kiko Travel Books' domain (trips,
 * guides, itineraries) so it stays reusable as a pure runtime verification
 * tool.
 */

const STATUS_VALUES = ["ok", "warning"] as const;

export default defineTool({
  description:
    "Record one small, application-neutral progress step for a runtime " +
    "smoke check. Does not read or write any product data.",
  inputSchema: z.object({
    step: z.string().min(1),
    status: z.enum(STATUS_VALUES),
    note: z.string().optional(),
  }),
  outputSchema: z.object({
    step: z.string(),
    status: z.enum(STATUS_VALUES),
    note: z.string().optional(),
    recordedAt: z.string(),
  }),
  async execute({ step, status, note }) {
    return {
      step,
      status,
      recordedAt: new Date().toISOString(),
      // Spread conditionally so an omitted `note` stays omitted rather than
      // becoming an explicit `undefined`, which `exactOptionalPropertyTypes`
      // rejects for an optional field.
      ...(note !== undefined ? { note } : {}),
    };
  },
});
