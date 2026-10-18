import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExportFeed, ExportFeedSchema } from '../channels/schemas/export-feed.schema.js';
import { PropertiesModule } from '../properties/properties.module.js';
import { CalendarController } from './calendar.controller.js';
import { CalendarService } from './calendar.service.js';
import { Conflict, ConflictSchema } from './conflict.schema.js';
import { ConflictDetectionService } from './conflicts/conflict-detection.service.js';
import { EchoLookupService } from './conflicts/echo-lookup.service.js';
import { ConflictSweeper } from './conflicts/conflict-sweeper.js';
import { ConflictsController } from './conflicts/conflicts.controller.js';
import { ConflictsService } from './conflicts/conflicts.service.js';
import { Reservation, ReservationSchema } from './reservation.schema.js';
import { ReservationsController } from './reservations.controller.js';
import { ReservationsService } from './reservations.service.js';

/**
 * Reservations and blocks, the calendar, and conflict detection. Detection
 * listens to `reservations.changed`, so any module that changes entries only
 * publishes that event. Export feeds are read through their schema (no
 * channels module import) for echo detection.
 */
@Module({
  imports: [
    PropertiesModule,
    MongooseModule.forFeature([
      { name: Reservation.name, schema: ReservationSchema },
      { name: Conflict.name, schema: ConflictSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
    ]),
  ],
  controllers: [ReservationsController, CalendarController, ConflictsController],
  providers: [
    ReservationsService,
    CalendarService,
    ConflictsService,
    ConflictDetectionService,
    ConflictSweeper,
    EchoLookupService,
  ],
  exports: [ReservationsService, ConflictsService],
})
export class ReservationsModule {}
