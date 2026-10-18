import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ChannelConnection,
  ChannelConnectionSchema,
} from '../channels/schemas/connection.schema.js';
import { ExportFeed, ExportFeedSchema } from '../channels/schemas/export-feed.schema.js';
import { ComplianceModule } from '../compliance/compliance.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Property, PropertySchema } from '../properties/property.schema.js';
import { Conflict, ConflictSchema } from '../reservations/conflict.schema.js';
import { Reservation, ReservationSchema } from '../reservations/reservation.schema.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

/** Read-only summary across the workspace, mostly read through the other domains' schemas. */
@Module({
  imports: [
    OrganizationsModule,
    ComplianceModule,
    ReservationsModule,
    MongooseModule.forFeature([
      { name: Property.name, schema: PropertySchema },
      { name: ChannelConnection.name, schema: ChannelConnectionSchema },
      { name: Reservation.name, schema: ReservationSchema },
      { name: Conflict.name, schema: ConflictSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
