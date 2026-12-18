import { expect, it } from "vitest";
import { namespaceFor } from "@/ports/storage";

it("uses environment, owner, job, and artifact IDs in every storage key", () => {
  expect(namespaceFor("production", "owner-1", "job-a", "artifact-1"))
    .toBe("production/owner-1/job-a/artifact-1");
});
