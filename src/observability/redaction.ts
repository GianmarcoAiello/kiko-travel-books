const SENSITIVE_KEYS = new Set([
  "prompt", "systemprompt", "apikey", "authorization", "accesstoken",
  "refreshtoken", "password", "secret", "rawproviderresponse", "providerpayload",
  "childname", "email", "phone", "address",
]);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Produces a JSON-safe diagnostic value with sensitive fields removed. */
export function redactForPublicEvent(value: unknown): unknown {
  return redact(value, new WeakSet<object>());
}

function redact(value: unknown, stack: WeakSet<object>): unknown {
  if (value === null || typeof value !== "object") return value;
  if (stack.has(value)) return "[Circular]";
  stack.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => redact(item, stack));
    const result: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(normalizeKey(key))) continue;
      result[key] = redact(child, stack);
    }
    return result;
  } finally {
    // This is the active recursion stack, not a global visited set: shared
    // acyclic objects should be rendered in each location, while true cycles
    // are still bounded.
    stack.delete(value);
  }
}
