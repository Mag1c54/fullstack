import { Injectable, LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ElasticsearchLogSink } from './elasticsearch-log-sink.js';
import { createLogRecord, type LogLevelName } from './log-record.js';
import { safeStringify } from './safe-json.js';

@Injectable()
export class StructuredLogger implements LoggerService {
  private readonly service: string;

  constructor(
    configService: ConfigService,
    private readonly logSink: ElasticsearchLogSink,
  ) {
    this.service = configService.get<string>('app.name') ?? 'backend';
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('info', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('verbose', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write('fatal', message, optionalParams);
  }

  private write(
    level: LogLevelName,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    const record = createLogRecord({
      level,
      message,
      optionalParams,
      service: this.service,
    });
    const line = `${safeStringify(record)}\n`;

    if (level === 'error' || level === 'warn' || level === 'fatal') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }

    this.logSink.send(record);
  }
}
