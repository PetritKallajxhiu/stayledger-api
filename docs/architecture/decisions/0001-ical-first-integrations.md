# 0001 — Integrate through iCal feeds and host exports, not OTA APIs

**Status:** Accepted (2026-10-18)

## Context

The product's value depends on seeing every booking across Airbnb, Booking.com, Vrbo and smaller platforms. Research in October 2026 ([integration feasibility](../../product/integration-feasibility.md)) found:

- **Airbnb** API access is invitation-only for established software partners; there is no application path.
- **Booking.com** has paused onboarding of new connectivity providers and does not accept direct API connections from properties.
- **Vrbo / Expedia Group** connectivity is limited to approved partners with PCI obligations; no public application route for new vacation-rental software exists.
- Every platform in scope offers **iCal export and import** to any host, with documented limits (Airbnb refreshes imported calendars about every 3 hours; Booking.com iCal is only available to properties with up to 20 room types, one unit each, and no channel manager; Vrbo iCal is only available for listings not managed by other software).
- Hosts can download **earnings/payout exports** (CSV/XLS) manually.
- Certified intermediaries (Channex, Rentals United, NextPax) offer white-label APIs, but connecting through them makes us the host's single PMS (Airbnb allows one connected PMS per account) and requires certification.

## Decision

Phase 1 integrates only through iCal import/export and manual entries. Every provider sits behind a `FeedSource` boundary in `src/channels`, so additional sources (CSV uploads, PMS APIs such as Hostaway, a Channex "connected mode") can be added without changing reservations, conflicts or compliance.

We never collect platform passwords, never automate platform websites, and never scrape.

## Consequences

- The product can launch without anyone's approval and works with every major platform today.
- iCal carries dates and minimal text only: no prices, guest counts or messages. Guest names are added manually.
- We cannot prevent double bookings: platforms read our export feeds on their own schedule. The product detects and alerts, and the copy says so.
- Booking.com and Vrbo hosts who already use a channel manager cannot use iCal; they are outside our initial ICP.
- Feed formats are undocumented and can change; parsing is defensive and covered by fixtures, and live-feed tests are part of the validation plan.
