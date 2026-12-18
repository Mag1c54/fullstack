import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { ElasticsearchLogSink } from './elasticsearch-log-sink.js';
import type { LogRecord } from './log-record.js';

const record: LogRecord = {
  '@timestamp': '2026-01-01T10:00:00.000Z',
  timestamp: '2026-01-01T10:00:00.000Z',
  level: 'info',
  service: 'Test API',
  event: 'employee.created',
  employeeId: 123,
};

function createConfigService(values: Record<string, unknown>): ConfigService {
  return {
    get: vi.fn((key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
    ),
  } as unknown as ConfigService;
}

describe('ElasticsearchLogSink', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is disabled when no Elasticsearch URL is configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const sink = new ElasticsearchLogSink(
      createConfigService({
        'logging.elasticsearch.url': '',
        'logging.elasticsearch.enabled': false,
      }),
    );

    sink.send(record);
    await sink.flush();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends queued logs in Elasticsearch bulk NDJSON format', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ errors: false }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const sink = new ElasticsearchLogSink(
      createConfigService({
        'logging.elasticsearch.url': 'http://elasticsearch:9200/',
        'logging.elasticsearch.index': 'nestjs-logs',
        'logging.elasticsearch.enabled': true,
        'logging.elasticsearch.flushIntervalMs': 60_000,
        'logging.elasticsearch.batchSize': 10,
      }),
    );

    sink.send(record);
    sink.send({ ...record, event: 'http.request', requestId: 'req-1' });
    await sink.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://elasticsearch:9200/_bulk');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['content-type']).toBe(
      'application/x-ndjson',
    );

    const lines = (init.body as string).trim().split('\n');
    expect(lines).toHaveLength(4);
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      index: { _index: 'nestjs-logs' },
    });
    expect(JSON.parse(lines[1] ?? '')).toEqual(record);
    expect(JSON.parse(lines[2] ?? '')).toEqual({
      index: { _index: 'nestjs-logs' },
    });
    expect(JSON.parse(lines[3] ?? '')).toMatchObject({
      event: 'http.request',
      requestId: 'req-1',
    });

    await sink.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await sink.onApplicationShutdown();
  });

  it('awaits an in-flight flush during graceful shutdown', async () => {
    let resolveFirstFetch!: (value: unknown) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstFetch = resolve;
          }),
      )
      .mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ errors: false }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const sink = new ElasticsearchLogSink(
      createConfigService({
        'logging.elasticsearch.url': 'http://elasticsearch:9200',
        'logging.elasticsearch.index': 'nestjs-logs',
        'logging.elasticsearch.enabled': true,
        'logging.elasticsearch.flushIntervalMs': 60_000,
        'logging.elasticsearch.batchSize': 1,
      }),
    );

    sink.send(record);
    sink.send({ ...record, event: 'http.request' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let shutdownFinished = false;
    const shutdown = sink.onApplicationShutdown().then(() => {
      shutdownFinished = true;
    });
    await Promise.resolve();
    expect(shutdownFinished).toBe(false);

    resolveFirstFetch({
      ok: true,
      json: vi.fn().mockResolvedValue({ errors: false }),
    });
    await shutdown;

    expect(shutdownFinished).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not throw and warns once when Elasticsearch is unavailable', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error('connect ECONNREFUSED'));
    vi.stubGlobal('fetch', fetchMock);
    const stderr = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const sink = new ElasticsearchLogSink(
      createConfigService({
        'logging.elasticsearch.url': 'http://elasticsearch:9200',
        'logging.elasticsearch.enabled': true,
        'logging.elasticsearch.flushIntervalMs': 60_000,
        'logging.elasticsearch.batchSize': 10,
      }),
    );

    sink.send(record);
    await expect(sink.flush()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(String(stderr.mock.calls[0]?.[0])).toContain(
      'elasticsearch.log_sink.unavailable',
    );
    await sink.onApplicationShutdown();
    expect(stderr).toHaveBeenCalledTimes(1);
  });
});
