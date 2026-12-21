import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LogRecord } from './log-record.js';
import { safeStringify } from './safe-json.js';

const DEFAULT_INDEX = 'nestjs-logs';
const DEFAULT_FLUSH_INTERVAL_MS = 1000;
const DEFAULT_BATCH_SIZE = 100;
const MAX_QUEUE_SIZE = 1000;
const REQUEST_TIMEOUT_MS = 3000;

/**
 * Ships structured JSON logs directly to Elasticsearch via the Bulk API.
 * Shipping is best-effort: Elasticsearch outages never break the application
 * and are reported once per process on stderr.
 */
@Injectable()
export class ElasticsearchLogSink implements OnApplicationShutdown {
  private readonly enabled: boolean;
  private readonly url: string;
  private readonly index: string;
  private readonly flushIntervalMs: number;
  private readonly batchSize: number;

  private readonly queue: LogRecord[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private activeFlush: Promise<void> | undefined;
  private closing = false;
  private warned = false;

  constructor(configService: ConfigService) {
    const url = (configService.get<string>('logging.elasticsearch.url') ?? '')
      .trim()
      .replace(/\/+$/, '');

    this.url = url;
    this.index =
      configService.get<string>('logging.elasticsearch.index') || DEFAULT_INDEX;
    this.enabled =
      url.length > 0 &&
      configService.get<boolean>('logging.elasticsearch.enabled', true);
    this.flushIntervalMs = Math.max(
      50,
      configService.get<number>(
        'logging.elasticsearch.flushIntervalMs',
        DEFAULT_FLUSH_INTERVAL_MS,
      ) ?? DEFAULT_FLUSH_INTERVAL_MS,
    );
    this.batchSize = Math.max(
      1,
      configService.get<number>(
        'logging.elasticsearch.batchSize',
        DEFAULT_BATCH_SIZE,
      ) ?? DEFAULT_BATCH_SIZE,
    );
  }

  send(record: LogRecord): void {
    if (!this.enabled) {
      return;
    }

    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.warnOnce(
        'Elasticsearch log queue is full; dropping new log records',
      );
      return;
    }

    this.queue.push(record);

    if (this.queue.length >= this.batchSize) {
      void this.flush();
      return;
    }

    this.schedule();
  }

  flush(): Promise<void> {
    if (!this.enabled) {
      return Promise.resolve();
    }

    if (this.activeFlush) {
      return this.activeFlush;
    }

    if (this.queue.length === 0) {
      return Promise.resolve();
    }

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }

    let run: Promise<void>;
    run = this.drainQueue().finally(() => {
      if (this.activeFlush === run) {
        this.activeFlush = undefined;
      }
    });
    this.activeFlush = run;
    return run;
  }

  private async drainQueue(): Promise<void> {
    try {
      while (this.queue.length > 0) {
        const batch = this.queue.splice(0, this.batchSize);
        const ok = await this.postBatch(batch);
        if (!ok) {
          break;
        }
      }
    } finally {
      if (this.queue.length > 0 && !this.closing) {
        this.schedule();
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.closing = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    await this.flush();
  }

  private schedule(): void {
    if (this.timer || this.closing) {
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, this.flushIntervalMs);
    this.timer.unref?.();
  }

  private async postBatch(batch: LogRecord[]): Promise<boolean> {
    const payload =
      batch
        .map(
          (record) =>
            `${safeStringify({ index: { _index: this.index } })}\n${safeStringify(record)}`,
        )
        .join('\n') + '\n';

    try {
      const response = await fetch(`${this.url}/_bulk`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-ndjson' },
        body: payload,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.warnOnce(
          `Elasticsearch log shipping failed with HTTP ${response.status}`,
        );
        return false;
      }

      const result = (await response.json()) as { errors?: boolean };
      if (result.errors) {
        this.warnOnce('Elasticsearch log shipping reported item errors');
        return false;
      }

      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.warnOnce(`Elasticsearch log shipping failed: ${reason}`);
      return false;
    }
  }

  private warnOnce(message: string): void {
    if (this.warned) {
      return;
    }

    this.warned = true;
    const timestamp = new Date().toISOString();
    process.stderr.write(
      `${JSON.stringify({
        '@timestamp': timestamp,
        timestamp,
        level: 'warn',
        service: 'logging',
        event: 'elasticsearch.log_sink.unavailable',
        message,
      })}\n`,
    );
  }
}
