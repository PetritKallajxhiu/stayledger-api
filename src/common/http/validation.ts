import { ValidationPipe, type ValidationError } from '@nestjs/common';
import type { FieldError } from '@stayledger/contracts';
import { AppException } from './app-exception.js';

/** Flattens class-validator's nested errors into `{ field: 'address.city', message }` pairs. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) => ({ field, message }));
    const nested = error.children?.length ? flattenValidationErrors(error.children, field) : [];
    return [...own, ...nested];
  });
}

/**
 * Global validation: unknown properties are rejected (not silently stripped),
 * payloads are transformed into DTO instances, and errors become 422 problem
 * details with per-field messages.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    validationError: { target: false, value: false },
    exceptionFactory: (errors) => AppException.validation(flattenValidationErrors(errors)),
  });
}
