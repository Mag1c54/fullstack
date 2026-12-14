import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import type { RequestWithContext } from '../interfaces/request-with-context.interface.js';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  method: string;
  timestamp: string;
  requestId: string;
}

interface PostgresError {
  code?: string;
  detail?: string;
  constraint?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<RequestWithContext>();
    const response = context.getResponse<Response>();

    const { status, error, message } = this.describe(exception);
    const body: ErrorBody = {
      statusCode: status,
      error,
      message,
      path: request.originalUrl ?? request.url,
      method: request.method,
      timestamp: new Date().toISOString(),
      requestId: request.requestId ?? 'unknown',
    };

    const logPayload = JSON.stringify({
      event: 'http.error',
      requestId: body.requestId,
      method: body.method,
      path: body.path,
      statusCode: body.statusCode,
      message: body.message,
      stack: status >= 500 && exception instanceof Error ? exception.stack : undefined,
    });

    if (status >= 500) {
      this.logger.error(logPayload);
    } else {
      this.logger.warn(logPayload);
    }

    response.status(status).json(body);
  }

  private describe(exception: unknown): {
    status: number;
    error: string;
    message: string | string[];
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        return { status, error: exception.name, message: payload };
      }

      const body = payload as Record<string, unknown>;
      return {
        status,
        error: typeof body.error === 'string' ? body.error : exception.name,
        message: this.normalizeMessage(body.message, exception.message),
      };
    }

    if (exception instanceof QueryFailedError) {
      const driverError = (exception as QueryFailedError & { driverError?: PostgresError })
        .driverError;

      if (driverError?.code === '23505') {
        return {
          status: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: 'A record with the same unique value already exists',
        };
      }

      if (driverError?.code === '23503') {
        return {
          status: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: 'The operation violates a relation between records',
        };
      }
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred. Please try again later.',
    };
  }

  private normalizeMessage(value: unknown, fallback: string): string | string[] {
    if (Array.isArray(value)) {
      return value.map(String);
    }

    if (typeof value === 'string') {
      return value;
    }

    return fallback;
  }
}
