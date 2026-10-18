import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ComplianceModule } from '../compliance/compliance.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Organization, OrganizationSchema } from '../organizations/schemas/organization.schema.js';
import { Property, PropertySchema } from '../properties/property.schema.js';
import { Reservation, ReservationSchema } from '../reservations/reservation.schema.js';
import { ChannelProperties } from './channel-properties.js';
import { ConnectionRemovalService } from './connections/connection-removal.service.js';
import { ConnectionsController } from './connections/connections.controller.js';
import { ConnectionsService } from './connections/connections.service.js';
import { FeedTestService } from './connections/feed-test.service.js';
import { ExportCalendarService } from './export-feeds/export-calendar.service.js';
import { ExportFeedsController } from './export-feeds/export-feeds.controller.js';
import { ExportFeedsService } from './export-feeds/export-feeds.service.js';
import { PublicFeedsController } from './export-feeds/public-feeds.controller.js';
import { DemoFeedSource, FeedSources, HttpFeedSource } from './fetching/feed-sources.js';
import { ChannelConnection, ChannelConnectionSchema } from './schemas/connection.schema.js';
import { ExportFeed, ExportFeedSchema } from './schemas/export-feed.schema.js';
import { SyncRun, SyncRunSchema } from './schemas/sync-run.schema.js';
import { EntryImporter } from './sync/entry-importer.js';
import { SyncLeases } from './sync/sync-leases.js';
import { SyncReporter } from './sync/sync-reporter.js';
import { SyncRunsController } from './sync/sync-runs.controller.js';
import { SyncRunsService } from './sync/sync-runs.service.js';
import { SyncScheduler } from './sync/sync-scheduler.js';
import { SyncService } from './sync/sync.service.js';

/**
 * Calendar channels: iCal imports (connections and the sync engine), export
 * feeds published to platforms, and generated demo feeds.
 */
@Module({
  imports: [
    OrganizationsModule,
    ComplianceModule,
    MongooseModule.forFeature([
      { name: ChannelConnection.name, schema: ChannelConnectionSchema },
      { name: SyncRun.name, schema: SyncRunSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
      { name: Reservation.name, schema: ReservationSchema },
      { name: Property.name, schema: PropertySchema },
      { name: Organization.name, schema: OrganizationSchema },
    ]),
  ],
  controllers: [
    ConnectionsController,
    SyncRunsController,
    ExportFeedsController,
    PublicFeedsController,
  ],
  providers: [
    ChannelProperties,
    ConnectionsService,
    ConnectionRemovalService,
    FeedTestService,
    SyncService,
    SyncReporter,
    SyncLeases,
    SyncScheduler,
    SyncRunsService,
    EntryImporter,
    HttpFeedSource,
    DemoFeedSource,
    FeedSources,
    ExportFeedsService,
    ExportCalendarService,
  ],
  exports: [ConnectionsService, SyncService, ExportFeedsService],
})
export class ChannelsModule {}
