import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivityEvent, ActivityEventSchema } from '../activity/activity.schema.js';
import { ActivityService } from '../activity/activity.service.js';
import {
  ChannelConnection,
  ChannelConnectionSchema,
} from '../channels/schemas/connection.schema.js';
import { Membership, MembershipSchema } from '../organizations/schemas/membership.schema.js';
import { Organization, OrganizationSchema } from '../organizations/schemas/organization.schema.js';
import { Property, PropertySchema } from '../properties/property.schema.js';
import { UsersModule } from '../users/users.module.js';
import { Alert, AlertSchema } from './alert.schema.js';
import { AlertsController } from './alerts.controller.js';
import { AlertsService } from './alerts.service.js';

/**
 * Alerts and the activity trail. Global because every feature module records
 * activity and raises or resolves alerts.
 */
@Global()
@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Alert.name, schema: AlertSchema },
      { name: ActivityEvent.name, schema: ActivityEventSchema },
      { name: Membership.name, schema: MembershipSchema },
      { name: Organization.name, schema: OrganizationSchema },
      // Read to keep demo data out of alert emails.
      { name: Property.name, schema: PropertySchema },
      { name: ChannelConnection.name, schema: ChannelConnectionSchema },
    ]),
  ],
  controllers: [AlertsController],
  providers: [AlertsService, ActivityService],
  exports: [AlertsService, ActivityService],
})
export class AlertsModule {}
