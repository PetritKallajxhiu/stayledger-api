import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { ErrorCode, FieldError, ProblemDetails } from '@stayledger/contracts';
import type { Request, Response } from 'express';
import { AppException } from './app-exception.js';

const TITLES: Partial<Record<number, string>> = {
  400: 'Bad request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Payload too large',
  422: 'Unprocessable content',
  429: 'Too many requests',
  500: 'Internal server error',
};

const DEFAULT_CODES: Partial<Record<number, ErrorCode>> = {
  400: 'validation_failed',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'validation_failed',
  429: 'rate_limited',
};

interface MongoServerErrorLike {
  name: string;
  code?: number;
}

function isDuplicateKeyError(error: unknown): error is MongoServerErrorLike {
  return (
    typeof error === 'object' && error !== null && (error as MongoServerErrorLike).code === 11000
  );
}

/**
 * Renders every error as `application/problem+json`. Unknown errors are logged
 * with their stack and reported to the client without internal details.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: string }>();
    const response = http.getResponse<Response>();

    const problem = this.toProblem(exception);
    problem.instance = request.originalUrl
      ?.split('?')[0]
      ?.replace(/\/feeds\/[^/]+$/, '/feeds/[redacted]');
    if (request.id) problem.requestId = String(request.id);

    if (problem.status >= 500) {
      this.logger.error(
        { err: exception, requestId: problem.requestId },
        exception instanceof Error ? exception.message : 'Unhandled exception',
      );
    }

    if (response.headersSent) return;
    response.status(problem.status).type('application/problem+json').json(problem);
  }

  private toProblem(exception: unknown): ProblemDetails {
    if (exception instanceof AppException) {
      return this.build(
        exception.getStatus(),
        exception.code,
        exception.detail,
        exception.fieldErrors,
      );
    }
    if (exception instanceof ThrottlerException) {
      return this.build(
        429,
        'rate_limited',
        'Too many requests. Please wait a moment and try again.',
      );
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const detail =
        typeof body === 'object' &&
        body !== null &&
        'message' in body &&
        typeof body.message === 'string'
          ? body.message
          : exception.message;
      return this.build(
        status,
        DEFAULT_CODES[status] ?? 'internal_error',
        status >= 500 ? undefined : detail,
      );
    }
    if (isDuplicateKeyError(exception)) {
      return this.build(409, 'conflict', 'This record already exists.');
    }
    return this.build(HttpStatus.INTERNAL_SERVER_ERROR, 'internal_error');
  }

  private build(
    status: number,
    code: ErrorCode,
    detail?: string,
    errors?: FieldError[],
  ): ProblemDetails {
    const problem: ProblemDetails = {
      type: 'about:blank',
      title: TITLES[status] ?? 'Error',
      status,
      code,
    };
    if (detail) problem.detail = detail;
    if (errors?.length) problem.errors = errors;
    return problem;
  }
}
