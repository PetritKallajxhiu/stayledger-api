import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AppException } from '../common/http/app-exception.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Property, type PropertyRecord } from '../properties/property.schema.js';

export function asObjectId(value: Types.ObjectId | string): Types.ObjectId {
  return typeof value === 'string' ? toObjectId(value) : value;
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 11000;
}

/** Read access to the properties that calendars belong to, always scoped to the organization. */
@Injectable()
export class ChannelProperties {
  constructor(@InjectModel(Property.name) private readonly properties: Model<Property>) {}

  find(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId | string,
  ): Promise<PropertyRecord | null> {
    return this.properties
      .findOne({ _id: asObjectId(propertyId), organizationId })
      .lean<PropertyRecord>();
  }

  /** The property, or 404 when it is not in the organization and 409 when it is archived. */
  async active(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId | string,
  ): Promise<PropertyRecord> {
    const property = await this.find(organizationId, propertyId);
    if (!property) throw AppException.notFound('Property');
    if (property.status !== 'active')
      throw AppException.conflict('This property is archived. Restore it first.');
    return property;
  }

  /**
   * Like {@link active}, for a calendar or export feed a member adds: 409 for
   * demo properties too. They only hold sample data and never count towards
   * the plan, so they must not carry real calendars.
   */
  async activeNonDemo(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId | string,
  ): Promise<PropertyRecord> {
    const property = await this.active(organizationId, propertyId);
    if (property.isDemo) {
      throw AppException.conflict(
        'Demo properties only hold sample data and cannot be linked to real calendars. Add your own property instead.',
      );
    }
    return property;
  }

  async name(organizationId: Types.ObjectId, propertyId: Types.ObjectId): Promise<string> {
    return (await this.find(organizationId, propertyId))?.name ?? 'a removed property';
  }
}
