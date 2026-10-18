import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Alert, AlertSchema } from '../alerts/alert.schema.js';
import { ChannelsModule } from '../channels/channels.module.js';
import {
  ChannelConnection,
  ChannelConnectionSchema,
} from '../channels/schemas/connection.schema.js';
import { ExportFeed, ExportFeedSchema } from '../channels/schemas/export-feed.schema.js';
import { SyncRun, SyncRunSchema } from '../channels/schemas/sync-run.schema.js';
import { ComplianceModule } from '../compliance/compliance.module.js';
import {
  PropertyCompliance,
  PropertyComplianceSchema,
} from '../compliance/property-compliance.schema.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Organization, OrganizationSchema } from '../organizations/schemas/organization.schema.js';
import { Property, PropertySchema } from '../properties/property.schema.js';
import { Conflict, ConflictSchema } from '../reservations/conflict.schema.js';
import { Reservation, ReservationSchema } from '../reservations/reservation.schema.js';
import { DemoDataRemover } from './demo-data.remover.js';
import { DemoController } from './demo.controller.js';
import { DemoService } from './demo.service.js';

/**
 * The demo workspace. Calendars are created and synced through the channels
 * module; the models below are registered for creating demo-only records and
 * for removing everything attached to demo properties.
 */
@Module({
  imports: [
    OrganizationsModule,
    ComplianceModule,
    ChannelsModule,
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: Property.name, schema: PropertySchema },
      { name: Reservation.name, schema: ReservationSchema },
      { name: Conflict.name, schema: ConflictSchema },
      { name: PropertyCompliance.name, schema: PropertyComplianceSchema },
      { name: ChannelConnection.name, schema: ChannelConnectionSchema },
      { name: SyncRun.name, schema: SyncRunSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
      { name: Alert.name, schema: AlertSchema },
    ]),
  ],
  controllers: [DemoController],
  providers: [DemoService, DemoDataRemover],
  exports: [DemoService],
})
export class DemoModule {}
