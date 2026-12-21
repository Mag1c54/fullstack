export type LogLevelName =
  'info' | 'warn' | 'error' | 'debug' | 'verbose' | 'fatal';

export interface LogRecord {
  '@timestamp': string;
  timestamp: string;
  level: LogLevelName;
  service: string;
  context?: string;
  event?: string;
  message?: unknown;
  stack?: string;
  [key: string]: unknown;
}

export interface CreateLogRecordOptions {
  level: LogLevelName;
  message: unknown;
  optionalParams?: unknown[];
  service: string;
  now?: Date;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error)
  );
}

function isStackString(value: string): boolean {
  return /\n\s+at\s+/.test(value);
}

function serializeError(error: Error): Record<string, unknown> {
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  };
}

function parseMessage(message: unknown): Record<string, unknown> {
  if (message instanceof Error) {
    return {
      message: message.message,
      error: serializeError(message),
    };
  }

  if (typeof message === 'string') {
    const trimmed = message.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (isPlainObject(parsed)) {
          return parsed;
        }
      } catch {
        // Not JSON: keep the original message below.
      }
    }
    return { message };
  }

  if (isPlainObject(message)) {
    return message;
  }

  return { message };
}

/**
 * Converts NestJS Logger arguments into a flat JSON-friendly record.
 *
 * Existing callers pass `JSON.stringify({ event: '...', ... })` as the message,
 * so parsed JSON fields are promoted to top-level fields (event, requestId,
 * userId, ...) while level/timestamp/service are always controlled by the logger.
 */
export function createLogRecord(options: CreateLogRecordOptions): LogRecord {
  const timestamp = (options.now ?? new Date()).toISOString();
  const remaining = [...(options.optionalParams ?? [])];
  let context: string | undefined;
  let stack: string | undefined;

  // Nest Logger appends its context as the last optional parameter.
  if (remaining.length > 0) {
    const last = remaining[remaining.length - 1];
    if (typeof last === 'string') {
      if (
        (options.level === 'error' || options.level === 'fatal') &&
        remaining.length === 1 &&
        isStackString(last)
      ) {
        stack = last;
      } else {
        context = last;
      }
      remaining.pop();
    }
  }

  const fields: Record<string, unknown> = { ...parseMessage(options.message) };

  for (const param of remaining) {
    if (param === undefined || param === null) {
      continue;
    }

    if (param instanceof Error) {
      stack ??= param.stack;
      fields.error ??= serializeError(param);
      continue;
    }

    if (isPlainObject(param)) {
      Object.assign(fields, param);
      continue;
    }

    if (
      typeof param === 'string' &&
      stack === undefined &&
      (options.level === 'error' || options.level === 'fatal')
    ) {
      stack = param;
    }
  }

  const record: LogRecord = {
    ...fields,
    '@timestamp': timestamp,
    timestamp,
    level: options.level,
    service: options.service,
  };

  if (context) {
    record.context = context;
  }

  if (stack) {
    record.stack = stack;
  }

  return record;
}
