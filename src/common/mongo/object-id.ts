import { Injectable, type PipeTransform } from '@nestjs/common';
import { Types } from 'mongoose';
import { AppException } from '../http/app-exception.js';

const OBJECT_ID = /^[a-f\d]{24}$/i;

export function isObjectIdString(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID.test(value);
}

export function toObjectId(value: string): Types.ObjectId {
  return new Types.ObjectId(value);
}

/**
 * Validates `:id` route parameters. Malformed ids are answered as 404 so they
 * look identical to ids that exist but belong to someone else.
 */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isObjectIdString(value)) throw AppException.notFound();
    return value;
  }
}
