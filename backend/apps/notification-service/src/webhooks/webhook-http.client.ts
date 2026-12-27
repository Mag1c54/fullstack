import * as http from 'node:http';
import * as https from 'node:https';
import type { ValidatedTarget } from './ssrf-validator.service.js';
import {
  WEBHOOK_MAX_RESPONSE_BYTES,
  WEBHOOK_RESPONSE_SNIPPET_LENGTH,
} from './webhooks.constants.js';

export interface PinnedPostOptions {
  timeoutMs: number;
  maxResponseBytes?: number;
}

export interface PinnedPostResult {
  statusCode: number;
  bodySnippet: string;
}

export async function postJsonPinned(
  target: ValidatedTarget,
  rawBody: string,
  headers: Record<string, string>,
  options: PinnedPostOptions,
): Promise<PinnedPostResult> {
  const maxBytes = options.maxResponseBytes ?? WEBHOOK_MAX_RESPONSE_BYTES;
  const transport = target.url.protocol === 'https:' ? https : http;
  const hostname = target.url.hostname.replace(/^\[|\]$/g, '');

  return new Promise<PinnedPostResult>((resolve, reject) => {
    let settled = false;
    let deadline: NodeJS.Timeout;
    const finish = (
      callback: (value: PinnedPostResult) => void,
      value: PinnedPostResult,
    ) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(deadline);
      callback(value);
    };
    const fail = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(deadline);
      reject(error);
    };

    const requestOptions = {
      protocol: target.url.protocol,
      hostname,
      port: target.url.port ? Number(target.url.port) : undefined,
      path: `${target.url.pathname}${target.url.search}`,
      method: 'POST',
      headers: {
        ...headers,
        host: target.url.host,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(rawBody)),
      },
      servername: target.url.protocol === 'https:' ? hostname : undefined,
      lookup: (
        _hostname: string,
        _opts: unknown,
        callback: (
          error: NodeJS.ErrnoException | null,
          address: string,
          family: number,
        ) => void,
      ) => {
        callback(null, target.address, target.family);
      },
    } as https.RequestOptions;

    const request = transport.request(requestOptions, (response) => {
      const chunks: Buffer[] = [];
      let total = 0;
      const statusCode = response.statusCode ?? 0;
      response.on('data', (chunk: Buffer) => {
        if (total >= maxBytes) {
          return;
        }
        const remaining = maxBytes - total;
        const slice =
          chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        chunks.push(slice);
        total += slice.length;
      });
      response.on('end', () => {
        finish(resolve, {
          statusCode,
          bodySnippet: Buffer.concat(chunks)
            .toString('utf8')
            .slice(0, WEBHOOK_RESPONSE_SNIPPET_LENGTH),
        });
      });
      response.on('error', (error) => fail(error));
      response.on('aborted', () =>
        fail(new Error('Webhook response was aborted')),
      );
    });

    deadline = setTimeout(() => {
      request.destroy(new Error('Webhook request timed out'));
      fail(new Error('Webhook request timed out'));
    }, options.timeoutMs);
    request.setTimeout(options.timeoutMs, () => {
      request.destroy(new Error('Webhook request timed out'));
    });
    request.on('error', (error) => fail(error));
    request.end(rawBody);
  });
}
