import { describe, expect, it } from "vitest";
import { InProcessSandboxExecutor } from "@/adapters/sandbox/sandbox-executor";

describe("sandbox executor", () => {
  it("rejects output larger than the configured limit", async () => {
    const executor = new InProcessSandboxExecutor();
    await expect(executor.execute(async () => new Uint8Array(5), { timeoutMs: 100, maxOutputBytes: 4 })).rejects.toThrow("sandbox-output-too-large");
  });

  it("enforces the execution timeout", async () => {
    const executor = new InProcessSandboxExecutor();
    await expect(executor.execute(() => new Promise<Uint8Array>((resolve) => setTimeout(() => resolve(new Uint8Array()), 30)), { timeoutMs: 1, maxOutputBytes: 10 })).rejects.toThrow("sandbox-timeout");
  });

  it.each([
    [{ timeoutMs: 0, maxOutputBytes: 10 }, "sandbox-invalid-timeout"],
    [{ timeoutMs: 10, maxOutputBytes: 0 }, "sandbox-invalid-output-limit"],
  ] as const)("rejects invalid policy %j", async (policy, error) => {
    await expect(new InProcessSandboxExecutor().execute(async () => new Uint8Array(), policy)).rejects.toThrow(error);
  });
});
