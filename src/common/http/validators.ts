import { isIsoDate, isValidTimeZone } from '@stayledger/contracts';
import { registerDecorator, ValidateIf, type ValidationOptions } from 'class-validator';

function rule(
  name: string,
  message: string,
  validate: (value: unknown) => boolean,
  options?: ValidationOptions,
) {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name,
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message, ...options },
      validator: { validate },
    });
  };
}

/** IANA time zone name known to the runtime, e.g. `Europe/Paris`. */
export const IsTimeZone = (options?: ValidationOptions) =>
  rule(
    'isTimeZone',
    'Choose a valid time zone, e.g. Europe/London.',
    (value) => typeof value === 'string' && value.length <= 64 && isValidTimeZone(value),
    options,
  );

/** Real calendar date in `YYYY-MM-DD` form. */
export const IsIsoDateOnly = (options?: ValidationOptions) =>
  rule(
    'isIsoDateOnly',
    'Use a valid date in YYYY-MM-DD format.',
    (value) => isIsoDate(value),
    options,
  );

/** ISO 3166-1 alpha-2 country code in upper case, e.g. `GB`. */
export const IsCountryCode = (options?: ValidationOptions) =>
  rule(
    'isCountryCode',
    'Use a two-letter ISO country code, e.g. GB.',
    (value) => typeof value === 'string' && /^[A-Z]{2}$/.test(value),
    options,
  );

/**
 * Optional, but `null` is rejected: for fields that can be left out of a
 * request but never cleared. (`@IsOptional()` would let `null` through.)
 */
export const OptionalNonNullable = () =>
  ValidateIf((_object: object, value: unknown) => value !== undefined);
