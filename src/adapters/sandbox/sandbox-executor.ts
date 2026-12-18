export type SandboxPolicy = { timeoutMs: number; maxOutputBytes: number; workingDirectory?: string };
export type SandboxResult = { output: Uint8Array; durationMs: number };

export interface SandboxExecutor {
  execute(task: () => Promise<Uint8Array>, policy: SandboxPolicy): Promise<SandboxResult>;
}

function validatePolicy(policy: SandboxPolicy): void {
  if (!Number.isInteger(policy.timeoutMs) || policy.timeoutMs <= 0) throw new Error("sandbox-invalid-timeout");
  if (!Number.isInteger(policy.maxOutputBytes) || policy.maxOutputBytes <= 0) throw new Error("sandbox-invalid-output-limit");
}

export class InProcessSandboxExecutor implements SandboxExecutor {
  async execute(task: () => Promise<Uint8Array>, policy: SandboxPolicy): Promise<SandboxResult> {
    validatePolicy(policy);
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const output = await Promise.race([
        task(),
        new Promise<Uint8Array>((_, reject) => { timer = setTimeout(() => reject(new Error("sandbox-timeout")), policy.timeoutMs); }),
      ]);
      if (output.byteLength > policy.maxOutputBytes) throw new Error("sandbox-output-too-large");
      return { output, durationMs: Date.now() - started };
    } finally { if (timer) clearTimeout(timer); }
  }
}
