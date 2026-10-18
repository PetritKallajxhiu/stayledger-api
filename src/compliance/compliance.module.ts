import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExportFeed, ExportFeedSchema } from '../channels/schemas/export-feed.schema.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Property, PropertySchema } from '../properties/property.schema.js';
import { Reservation, ReservationSchema } from '../reservations/reservation.schema.js';
import { ComplianceAlerts } from './compliance-alerts.js';
import { ComplianceEvaluator } from './compliance-evaluator.js';
import { ComplianceEnforcement, ComplianceLevels } from './compliance-ports.js';
import {
  ComplianceEnforcementService,
  ComplianceLevelsService,
} from './compliance-ports.providers.js';
import { ComplianceController } from './compliance.controller.js';
import { ComplianceService } from './compliance.service.js';
import { PropertyCompliance, PropertyComplianceSchema } from './property-compliance.schema.js';

/**
 * Night caps and registration. Reads properties, reservations and export feeds
 * (to recognise echoes) through its own model registrations and must not
 * import the properties, reservations or channels modules: they depend on this
 * one through the ports it exports.
 */
@Module({
  imports: [
    OrganizationsModule,
    MongooseModule.forFeature([
      { name: PropertyCompliance.name, schema: PropertyComplianceSchema },
      { name: Property.name, schema: PropertySchema },
      { name: Reservation.name, schema: ReservationSchema },
      { name: ExportFeed.name, schema: ExportFeedSchema },
    ]),
  ],
  controllers: [ComplianceController],
  providers: [
    ComplianceService,
    ComplianceEvaluator,
    ComplianceAlerts,
    { provide: ComplianceEnforcement, useClass: ComplianceEnforcementService },
    { provide: ComplianceLevels, useClass: ComplianceLevelsService },
  ],
  exports: [ComplianceEnforcement, ComplianceLevels, ComplianceEvaluator],
})
export class ComplianceModule {}
