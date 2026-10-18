import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ChannelConnection,
  ChannelConnectionSchema,
} from '../channels/schemas/connection.schema.js';
import { ExportFeed, ExportFeedSchema } from '../channels/schemas/export-feed.schema.js';
import { ComplianceModule } from '../compliance/compliance.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Conflict, ConflictSchema } from '../reservations/conflict.schema.js';
import { Reservation, ReservationSchema } from '../reservations/reservation.schema.js';
import { PropertiesController } from './properties.controller.js';
import { PropertiesService } from './properties.service.js';
import { PropertyStatsService } from './property-stats.service.js';
import { Property, PropertySchema } from './property.schema.js';

/**
 * Properties and their list-view stats. Connections, export feeds,
 * reservations and conflicts are read through their schemas only (no module
 * imports), so the modules that own them can depend on this one.
 */
@Module({
  imports: [
    OrganizationsModule,
    ComplianceModule,
    MongooseModule.forFeature([
      { name: Property.name, schema: PropertySchema },
      { name: ChannelConnection.name, schema: ChannelConnectionSchema },
      { name: Reservation.name, schema: ReservationSchema },
      { name: Conflict.name, schema: ConflictSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
    ]),
  ],
  controllers: [PropertiesController],
  providers: [PropertiesService, PropertyStatsService],
  exports: [PropertiesService],
})
export class PropertiesModule {}
