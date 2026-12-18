import { Global, Module } from '@nestjs/common';
import { ElasticsearchLogSink } from './elasticsearch-log-sink.js';
import { StructuredLogger } from './structured-logger.service.js';

@Global()
@Module({
  providers: [ElasticsearchLogSink, StructuredLogger],
  exports: [StructuredLogger, ElasticsearchLogSink],
})
export class LoggingModule {}
