/**
 * JSON.stringify for log records that never throws on circular references or
 * BigInt values. Logging must never break the request or job that emits a log.
 */
export function safeStringify(value: unknown): string {
  const seen = new WeakSet<object>();

  try {
    const json = JSON.stringify(value, (_key, nested: unknown) => {
      if (typeof nested === 'bigint') {
        return nested.toString();
      }

      if (typeof nested === 'object' && nested !== null) {
        if (seen.has(nested)) {
          return '[Circular]';
        }
        seen.add(nested);
      }

      return nested;
    });

    return json ?? 'null';
  } catch {
    return '{"message":"[Unserializable log record]"}';
  }
}
