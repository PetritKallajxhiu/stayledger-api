import type { PropertyComplianceSettings } from '@stayledger/contracts';
import type { PropertyComplianceRecord } from './property-compliance.schema.js';

export function toComplianceSettingsDto(
  record: PropertyComplianceRecord,
): PropertyComplianceSettings {
  return {
    propertyId: record.propertyId.toHexString(),
    jurisdiction: record.jurisdiction,
    capOverride: record.capOverride,
    registrationNumber: record.registrationNumber,
    priorNights: record.priorNights,
    priorNightsYear: record.priorNightsYear,
    enforceInExportFeeds: record.enforceInExportFeeds,
    bufferNights: record.bufferNights,
  };
}
