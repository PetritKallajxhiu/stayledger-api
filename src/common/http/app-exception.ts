import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode, FieldError } from '@stayledger/contracts';

/**
 * Domain error with a stable machine-readable code. Rendered as RFC 9457
 * problem details by {@link ProblemDetailsFilter}.
 */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    readonly detail: string,
    readonly fieldErrors: FieldError[] = [],
  ) {
    super({ code, detail, errors: fieldErrors }, status);
  }

  static notFound(what = 'Resource'): AppException {
    return new AppException(HttpStatus.NOT_FOUND, 'not_found', `${what} not found.`);
  }

  static forbidden(detail = 'You do not have permission to do this.'): AppException {
    return new AppException(HttpStatus.FORBIDDEN, 'forbidden', detail);
  }

  static conflict(detail: string, code: ErrorCode = 'conflict'): AppException {
    return new AppException(HttpStatus.CONFLICT, code, detail);
  }

  static unauthenticated(detail = 'Sign in to continue.'): AppException {
    return new AppException(HttpStatus.UNAUTHORIZED, 'unauthenticated', detail);
  }

  static validation(errors: FieldError[], detail = 'Some fields are invalid.'): AppException {
    return new AppException(HttpStatus.UNPROCESSABLE_ENTITY, 'validation_failed', detail, errors);
  }

  static badRequest(detail: string, code: ErrorCode = 'validation_failed'): AppException {
    return new AppException(HttpStatus.BAD_REQUEST, code, detail);
  }
}
