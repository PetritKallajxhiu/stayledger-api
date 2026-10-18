import { JURISDICTIONS } from '@stayledger/contracts';
import {
  capApproachingText,
  capReachedText,
  limitLabel,
  placeName,
  registrationMissingText,
} from './compliance-alert-text.js';
import { computeComplianceStatus, defaultComplianceSettings } from './compliance-calculator.js';

const LONDON = JURISDICTIONS['GB-LND'];

function londonStatus(priorNights: number, enforceInExportFeeds = false) {
  return computeComplianceStatus({
    propertyId: '64b7f0c2a1b2c3d4e5f60718',
    propertyName: 'Shoreditch Studio',
    settings: {
      ...defaultComplianceSettings('64b7f0c2a1b2c3d4e5f60718'),
      jurisdiction: 'GB-LND',
      priorNights,
      priorNightsYear: 2026,
      enforceInExportFeeds,
    },
    stays: [],
    year: 2026,
    today: '2026-10-18',
    limitEnforcementEntitled: true,
  });
}

describe('compliance alert text', () => {
  it('names places and limits plainly', () => {
    expect(placeName(LONDON)).toBe('London');
    expect(placeName(JURISDICTIONS['NL-AMS-15'])).toBe('Amsterdam');
    expect(limitLabel(LONDON, 90)).toBe('London 90-night limit');
    expect(limitLabel(LONDON, 60)).toBe('London limit, set to 60 nights');
    expect(limitLabel(JURISDICTIONS.custom, 45)).toBe('your 45-night limit');
  });

  it('describes an approaching limit with exact counts', () => {
    const text = capApproachingText(londonStatus(70), LONDON, 90);
    expect(text.title).toBe('Shoreditch Studio is approaching its 2026 night limit');
    expect(text.message).toContain(
      'Shoreditch Studio has 70 of 90 nights booked in 2026 (London 90-night limit)',
    );
    expect(text.message).toContain('20 nights remain');
    expect(text.message).toContain('local authority');
  });

  it('distinguishes nights left, reached and over the limit', () => {
    const near = capReachedText(londonStatus(89, true), LONDON, 90);
    expect(near.title).toBe('Shoreditch Studio is 1 night from its 2026 night limit');
    expect(near.message).toContain(
      'Shoreditch Studio has 89 of 90 nights booked in 2026 (London 90-night limit).',
    );
    expect(near.message).toContain('export feeds now show the rest of the year as unavailable');

    expect(capReachedText(londonStatus(90), LONDON, 90).title).toBe(
      'Shoreditch Studio has reached its 2026 night limit',
    );

    const over = capReachedText(londonStatus(93), LONDON, 90);
    expect(over.title).toBe('Shoreditch Studio is over its 2026 night limit');
    expect(over.message).toContain('3 nights more than the limit');
    expect(over.message).toContain('turn on limit enforcement');
  });

  it('never states a legal conclusion as certain', () => {
    const texts = [
      capApproachingText(londonStatus(70), LONDON, 90),
      capReachedText(londonStatus(93), LONDON, 90),
      registrationMissingText('Marais Apartment', JURISDICTIONS['FR-PAR']),
    ];
    for (const { message } of texts) {
      expect(message).toMatch(/local authority/);
      expect(message).not.toMatch(/illegal|unlawful|you must|guarantee/i);
    }
  });

  it('asks for the registration number using the local label', () => {
    expect(registrationMissingText('Marais Apartment', JURISDICTIONS['FR-PAR'])).toEqual({
      title: 'Registration number missing for Marais Apartment',
      message:
        'Paris usually requires a registration number (Numéro d’enregistrement) for short-term rentals. ' +
        'Add it to Marais Apartment’s compliance settings to keep it on record. ' +
        'Confirm the requirement with your local authority.',
    });
    expect(registrationMissingText('Canal House Loft', JURISDICTIONS['NL-AMS']).message).toMatch(
      /^Amsterdam usually requires a registration number for short-term rentals\./,
    );
  });
});
