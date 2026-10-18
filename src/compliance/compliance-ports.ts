import type { ComplianceLevel, IsoDate } from '@stayledger/contracts';
import type { Types } from 'mongoose';

/**
 * What other modules need from compliance, expressed as abstract classes so
 * they can be injected without importing the compliance implementation.
 * `ComplianceModule` provides and exports the implementations.
 */

/** Used by export feeds to close every platform once a night cap is reached. */
export abstract class ComplianceEnforcement {
  /**
   * Dates to publish as unavailable because the property has reached its cap
   * (minus the safety buffer) for the current year, or `null` when enforcement
   * is off, not entitled by the plan, or the cap is not reached.
   * The range is half-open: [start, end).
   */
  abstract enforcementBlock(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId,
    today: IsoDate,
  ): Promise<{ start: IsoDate; end: IsoDate } | null>;
}

/** Used by property list views. */
export abstract class ComplianceLevels {
  /** Current-year level per property id; properties without settings are `not_tracked`. */
  abstract levels(
    organizationId: Types.ObjectId,
    propertyIds: Types.ObjectId[],
  ): Promise<Map<string, ComplianceLevel>>;
}
