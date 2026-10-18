# Stayledger: integration feasibility

**As of:** 2026-10-18 · **Companion:** [Product discovery](./discovery.md)

This document records which integrations a new 1–3 engineer SaaS can realistically use today, what each one actually delivers, and what remains unverified. It is consistent with the decisions brief of 2026-10-18.

**Tiers (used exactly):**

- **Available now**: needs no approval, certification or commercial agreement from a platform or vendor. It uses only what the host controls: iCal URLs, manual entries and files the host downloads.
- **Requires approval**: needs a platform's or vendor's partner approval, certification or commercial agreement before we can offer it to customers in production. This applies even where a key issued by the customer works technically today.
- **Not available / future**: closed to a new entrant today, defunct, or excluded by a product decision.

**Confidence:**

- **H**: we read the primary source, or the adversarial pass confirmed it.
- **M**: we saw a primary-source search snippet only, or consistent secondary sources.
- **L**: a single vendor or secondary source, a stale source, or sources that conflict.

**Verification:** "verified", "corrected" and "unverified" refer to the adversarial fact-check (§12). The Airbnb, Booking.com, Vrbo/Expedia and connectivity notes were fact-checked. The long-tail-platform and compliance notes were not.

**Hard rules for every integration:**

- No scraping and no browser automation.
- We never collect OTA passwords.
- We never imply an official partnership.
- Feeds are described as the host's own authorised calendar exports.

---

## 1. Summary matrix

| Platform                                                            | Official API?                                                                                | Access model                                                                                                                                     | iCal import                                                                                                                                | iCal export                                                                                                                                | Host exports (CSV/XLS)                                                                                       | Realistic for us now                                                                                                           |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **Airbnb**                                                          | Yes: Homes API and Activities API. Docs sit behind a partner login. (H)                      | Invite-only Preferred/Preferred+ program: NDA, security review, API Terms. No way to apply. (H)                                                  | Yes. The URL must end in `.ics`. Airbnb refreshes every 3 h, limits manual refreshes, and imports up to 2 years. (H)                       | Yes. Future dates only, about 365 days. "Reserved" + reservation URL + last 4 phone digits. No names or prices. (M) Not offered for Luxe.  | Earnings/transaction CSV: configurable, no published schema. (H) Reservations CSV: treat as unavailable. (L) | **Available now**: iCal + earnings CSV upload. API: **Not available / future**. Via Channex: **Requires approval**             |
| **Booking.com**                                                     | Yes: Connectivity APIs (XML and JSON/REST). (H)                                              | Certified connectivity providers only. Onboarding of new providers is paused indefinitely. No direct connections from individual properties. (H) | Yes, but only for ≤20 room types × 1 unit each, with no XML provider. (M) May reject import URLs not hosted by an OTA (single source). (L) | Yes. `ical.booking.com/v1/export?t=…` (no `.ics`). Dates only, no guest data. (M)                                                          | Reservation list (XLS, sometimes CSV); Reservation statements (XLS/CSV); Payout information (PDF/CSV). (M)   | **Available now** for eligible properties. Whether Booking.com accepts our feed is unverified. API: **Not available / future** |
| **Vrbo / FeWo-direkt**                                              | Yes, partner-only. Moving to GraphQL; docs not public. (M)                                   | Discretionary Elite/Preferred program. No public application route found. (M)                                                                    | Yes. Up to 5 per property; shows the next 365 days. Only for listings managed in the Dashboard. (H)                                        | Yes, per listing, with an optional "tentative" toggle. Contents undocumented. Probably unavailable for listings connected to software. (M) | Payment history; Payout summary (CSV/XLS); Bank deposits (CSV). (H) Stay Tax report. (L)                     | **Available now** for Dashboard-managed listings. API: **Not available / future**                                              |
| **Expedia Partner Central**                                         | Yes: lodging XML and GraphQL APIs. (H)                                                       | Software providers only. PCI and the API License Agreement. CPP 2026/27 at Expedia's discretion. No direct property connections. (H)             | Undocumented; third-party reports conflict. (L)                                                                                            | Per room type, according to third-party guides. Some say the link must be requested from the account manager. (L)                          | Not researched                                                                                               | **Available now (unverified)** for the iCal export. API: **Not available / future**. Private residences are routed to Vrbo.    |
| **Agoda**                                                           | Yes: YCS, OTA, Content Push, Promotion and Messaging APIs. OAuth; certification per API. (H) | Partner questionnaire; no timeline for a reply. (H)                                                                                              | Yes ("Calendar connections"). Single-unit room types only. Refreshes several times a day. (H)                                              | Yes, on the same page. (H)                                                                                                                 | Not researched                                                                                               | **Available now** for single-unit room types                                                                                   |
| **Google Vacation Rentals**                                         | Yes: listing and price feeds for connectivity partners. (H)                                  | Interest form, privacy contract, booking website and landing page, Price Accuracy Score. 8–12 weeks. Individual owners are not eligible. (H)     | No                                                                                                                                         | No                                                                                                                                         | n/a                                                                                                          | **Not available / future**: it needs a direct-booking site, which is a non-goal                                                |
| **Holidu** (+ ferienwohnungen.de, chambres-hotes.fr, clubrural.com) | None found (not researched)                                                                  | —                                                                                                                                                | Yes, per property. Lists its compatible sources; makes no compatibility guarantee. (H)                                                     | Yes. (H)                                                                                                                                   | Not researched                                                                                               | **Available now**. Importing our feed into Holidu is untested                                                                  |
| **Hipcamp**                                                         | No public API. Integrations only through listed PMS or channel-manager partners. (M)         | Partners request access by email. (M)                                                                                                            | Yes, per unit; Live listings only, desktop only. (M) One third-party source says export-only.                                              | Yes. (M)                                                                                                                                   | Not researched                                                                                               | **Available now**                                                                                                              |
| **Plum Guide**                                                      | None mentioned. (M)                                                                          | —                                                                                                                                                | Yes. (M)                                                                                                                                   | Yes. (M)                                                                                                                                   | Not researched                                                                                               | **Available now**. Plum Guide requires automated sync with every platform                                                      |
| **Glamping Hub**                                                    | None mentioned. (M)                                                                          | —                                                                                                                                                | Yes, per unit. Listed sources only (Airbnb, Google, Vrbo, MyAllocator); generic URLs unverified. (M)                                       | Yes; refreshes 6×/day according to MyAllocator. (M)                                                                                        | Not researched                                                                                               | **Available now**. Generic import is unverified                                                                                |
| **Interhome / atraveo**                                             | Not researched                                                                               | —                                                                                                                                                | Yes: "Imported Calendar (ICS)" in the Home Owner Portal. (L)                                                                               | Yes: "Export this calendar (ICS)". About 60 min lag. (L)                                                                                   | Not researched                                                                                               | **Available now** (low confidence)                                                                                             |
| **Furnished Finder**                                                | No. (M)                                                                                      | —                                                                                                                                                | Only Airbnb or Vrbo URLs; about 24 h. (M)                                                                                                  | None. (M)                                                                                                                                  | —                                                                                                            | **Not available / future**: manual entries only                                                                                |
| **Tripadvisor** (FlipKey, Holiday Lettings, Niumba)                 | —                                                                                            | Rental bookings shut down; check-ins from 1 Nov 2024 were cancelled. (H)                                                                         | Links expected to stop working. (L)                                                                                                        | —                                                                                                                                          | —                                                                                                            | **Not available / future**: defunct; never list it as a channel                                                                |
| **HomeToGo / Casamundo**                                            | Partner connections through connected PMSs or channel managers. (M)                          | Connection form and onboarding (about 2 weeks via OwnerRez). (M)                                                                                 | No evidence. (M)                                                                                                                           | No evidence. (M)                                                                                                                           | Not researched                                                                                               | **Not available / future**: only through channel managers                                                                      |
| **Marriott Homes & Villas**                                         | Through approved connectivity providers. (M)                                                 | Approved professional managers only. Minimum portfolio 20–50 (sources conflict). (L)                                                             | None found                                                                                                                                 | None found                                                                                                                                 | —                                                                                                            | **Not available / future**                                                                                                     |
| **Trip.com**                                                        | Through channel managers (Rentals United, NextPax, RateGain). (L)                            | Commercial. Rentals United onboarding takes about 6 weeks. (L)                                                                                   | No evidence (research incomplete). (L)                                                                                                     | No evidence. (L)                                                                                                                           | —                                                                                                            | **Not available / future**                                                                                                     |

---

## 2. Airbnb

### 2.1 Official API: status and requirements

**Developer portal** ([developer.withairbnb.com](https://developer.withairbnb.com/), H)

- Lists a **Homes API**: Getting Started, Sandbox V2, Manage Listings, Sync Availability Checks, Reservations, Changelog, Versioning.
- Lists an **Activities API**: Attributes, Sync Availability Checks, Messages API.
- Every docs and changelog page redirects to a partner login.

**Access** (H, verified)

- There is no self-serve sign-up and no way to apply. The [Software Partners](https://www.airbnb.com/software-partners) page shows about 19 Preferred+ and about 21 Preferred partners. The [All partners](https://www.airbnb.com/software-partners/all-partners) page lists about 317 at the base tier. None of these pages has an apply path.
- Vendors say Airbnb invites partners itself and is not taking requests ([Hospitable](https://hospitable.com/airbnb-partnerships), M). We found no official Airbnb statement either way.
- Moving up the tiers reportedly takes years.

**Requirements** ([API Terms, 2025-10-15](https://www.airbnb.com/terms/api), H, verified)

| Section | Requirement                                                                                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §1.3    | Mutual NDA, API Terms and Partner Specific Terms. A data-security review. All mandatory features implemented within 6 months of release. Airbnb decides which scopes are available.                  |
| §1.4    | Register and keep an Airbnb account.                                                                                                                                                                 |
| §1.5    | Provide a demo account on request.                                                                                                                                                                   |
| §1.6    | Update the client promptly for new releases.                                                                                                                                                         |
| §1.7    | Airbnb may impose rate limits at any time.                                                                                                                                                           |
| §2.3    | MFA, OWASP-based testing, vulnerability scans at least quarterly, and patching within 7/30/90/180 days (critical/high/medium/low). Incidents reported within 1 h for sensitive data, 24 h otherwise. |

No API fees are stated.

**Status:** **Not available / future.**

### 2.2 Authorization model (for API partners)

([Airbnb 2958](https://www.airbnb.com/help/article/2958), [2347](https://www.airbnb.com/help/article/2347), H)

- **How hosts connect:** the host connects from the software's side by logging in to Airbnb and approving the app through OAuth. The app then appears under Account settings > Privacy > Connected services. "Remove access" there disconnects every linked listing at once.
- **One PMS per account:** several kinds of software can connect to one account (for example a PMS and a messaging tool), but an existing **PMS must be removed** before a new one connects. Through Channex the OAuth link is valid for 2 hours, and only **one connection is allowed per Airbnb account** (H, verified).
- **Sync modes per listing:**
  - _Pricing and availability_: content and booking settings stay managed on Airbnb.
  - _Everything_: listing info, photos, pricing and calendar can only be edited in the software.
  - Luxe listings are forced to Pricing and availability.
- **Changing modes:** sync settings can no longer be changed from the listing page. The host must use the link in the email Airbnb sent when the listing was published.
- **Reservation delivery:** reservations normally reach the software instantly, but can take a few hours.

### 2.3 Operations

Evidence comes second-hand, through certified partner Channex ([Channex Airbnb API](https://docs.channex.io/api-v.1-documentation/airbnb-api.md), M):

- OAuth connection, listing list and details, publish and unpublish.
- Pricing settings: default and weekend price, extra guests, cleaning, pet and other fees, pass-through occupancy taxes, long-stay and last-minute rules.
- Availability and restrictions (minimum stay is arrival-based only).
- Booking settings: Instant Book, check-in times, cancellation policy, house rules.
- Promotions, opportunities and checkout tasks.
- Loading future reservations. Accepting or declining reservation requests within 24 h.
- Inquiry pre-approval and special offers (inquiries cannot be declined).
- Accepting, declining or cancelling alteration requests.
- Messaging threads with attachments.
- Reviews: read, reply, and host-reviews-guest.

Not available: listing creation, photos and amenities.

### 2.4 Fees and terms restrictions

**API Terms §2.2: data-use bans** ([API Terms](https://www.airbnb.com/terms/api), H, verified and corrected)

| Clause | Ban                                                                                                                                                                      | Exception possible?                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| (A)    | Scraping, or keeping static copies or databases of data. **(A)(ii): using API content to analyse, derive or optimise any demographic, pricing, financial or other data** | **No exception for (A)(ii)**                            |
| (E)    | Sharing or selling data to third parties                                                                                                                                 | Only through Partner Specific Terms                     |
| (F)    | Deriving income from the API or its data                                                                                                                                 | Only through Partner Specific Terms                     |
| (G)    | Using undocumented APIs (anything not listed on developer.airbnb.com)                                                                                                    | No                                                      |
| (I)    | Use in products that compete with Airbnb                                                                                                                                 | Only through Partner Specific Terms                     |
| (J)    | Unauthorised commercial messages                                                                                                                                         | Through Program Documentation or Partner Specific Terms |
| (P)    | Using "Airbnb" in product names                                                                                                                                          | No                                                      |
| (V)    | Platform-wide statistics or comparisons, rebranding or mirroring. **(V)(iii): platform-wide comparisons of booking or pricing data**                                     | **No exception for (V)(iii)**                           |
| (X)    | Payment processing                                                                                                                                                       | Through Partner Specific Terms                          |
| (Y)    | Advertising or marketing use without consent                                                                                                                             | —                                                       |

**Other API Terms clauses**

| Section  | Rule                                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §2.4     | Personal data may be used only for the Permitted Use and kept only for the term of the agreement.                                                          |
| §2.4B    | The API organisation is a separate controller.                                                                                                             |
| §2.4D(v) | No "selling" or "sharing" of California residents' data under the CCPA.                                                                                    |
| §2.4H    | These terms must be flowed down to our own users.                                                                                                          |
| §2.4J    | Give Airbnb 7 days' notice before disposing of data.                                                                                                       |
| §2.5B    | Non-public member content needs explicit written opt-in.                                                                                                   |
| §4.1     | Airbnb may suspend or terminate at any time (it only needs to make commercially reasonable efforts to give notice). The partner must give 60 days' notice. |
| §4.2     | Data must be deleted within 30 days of termination.                                                                                                        |
| §6.2     | Airbnb's liability is capped at USD 1,000.                                                                                                                 |

**Terms of Service** ([2026-02-05](https://www.airbnb.com/terms), H, verified)

- §11.1 bans bots, crawlers, scrapers and getting around security measures. Member data may be used only to facilitate a transaction.
- §16 bans disclosing account credentials.
- §5.4 and §11.1 ban steering guests off the platform.

**Which terms govern our path:** the API Terms govern API access. Our iCal and CSV path is governed instead by the Terms of Service and the [Host Privacy Standards](https://www.airbnb.com/help/article/2862). Under those, the host is the controller and may use service providers, which makes us their processor.

**Host fee:** the [host-only fee of 15.5%](https://www.airbnb.com/help/article/1857) (14–16% in some places) is required for hosts who use property management software, and the split fee is being phased out. We do not know whether iCal-only tools trigger this requirement. H

### 2.5 iCal behaviour

| Aspect                                     | Behaviour                                                                                                                                                                                                                    | Source                                                                                                                                                                                | Conf.                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Import refresh                             | Every 3 h automatically. Manual Refresh is rate-limited (no number published), and multiple calendars may update at different times. Each imported calendar shows its last update time.                                      | [Airbnb 99](https://www.airbnb.com/help/article/99)                                                                                                                                   | H, verified                                       |
| Import URL                                 | Must end in `.ics`.                                                                                                                                                                                                          | Airbnb 99                                                                                                                                                                             | H                                                 |
| Import horizon                             | Up to 2 years.                                                                                                                                                                                                               | Airbnb 99                                                                                                                                                                             | H                                                 |
| Import semantics                           | Nights _booked_ on the other calendar are blocked on Airbnb. Nights merely _blocked_ there **"may or may not"** be. Imports cannot be paused, only disconnected.                                                             | Airbnb 99                                                                                                                                                                             | H                                                 |
| Number of imports; re-export               | No maximum published ("multiple"). Undocumented whether nights blocked by an import appear again in Airbnb's own export.                                                                                                     | Airbnb 99, [1864](https://www.airbnb.com/help/article/1864)                                                                                                                           | Needs a live test                                 |
| Export location and scope                  | Calendar > [listing] > Availability > Connect calendars > Connect to another website. Includes Airbnb bookings, host blocks, and nights blocked by availability, preparation-time, advance-notice and minimum-stay settings. | Airbnb 99                                                                                                                                                                             | H                                                 |
| Booking events                             | `SUMMARY:Reserved`. DESCRIPTION has `Reservation URL: https://www.airbnb.com/hosting/reservations/details/<code>` and `Phone Number (Last 4 Digits)`. No guest name, email, price or times.                                  | [Uplisting](https://www.uplisting.io/blog/how-the-airbnb-icalendar-ical-changes-will-affect-you-and-how-to-avoid-disruption), [Beds24](https://wiki.beds24.com/index.php/Airbnb_iCal) | M (consistent since 1 Dec 2019; no official spec) |
| Block events                               | `Airbnb (Not available)`; older feeds used `Not available`.                                                                                                                                                                  | Forum (Dec 2024; returned 403 at verification)                                                                                                                                        | **L, unverified**                                 |
| Dates and UID                              | All-day `VALUE=DATE`. `DTEND` is exclusive and equals the checkout date. UIDs end in `@airbnb.com`.                                                                                                                          | Uplisting, Beds24                                                                                                                                                                     | M                                                 |
| Horizon                                    | Future dates only, about 365 days (Holidu says today + 364). A booking that crosses the boundary appears **cut off at the horizon, and its end date moves forward each day** until the real checkout.                        | [OwnerRez](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-airbnb), Beds24                                                                        | M                                                 |
| Pending and ghost blocks                   | Pending booking requests block dates. Abandoned checkouts can create "ghost" blocks.                                                                                                                                         | OwnerRez                                                                                                                                                                              | M, verified                                       |
| Luxe                                       | No iCal in either direction.                                                                                                                                                                                                 | OwnerRez                                                                                                                                                                              | M, verified                                       |
| Availability window                        | Must be "All future dates", or sync fails. The claim that Airbnb emits a block after the end of the window is **unverified**.                                                                                                | Beds24                                                                                                                                                                                | M / L                                             |
| URL format and rotation                    | `https://www.airbnb.com/calendar/ical/<listing_id>.ics?s=<secret>` comes from one third-party page, which also says the link can be regenerated. Airbnb's help says neither.                                                 | [Apify page](https://apify.com/khadinakbar/airbnb-calendar-availability-scraper) (cited for URL format only)                                                                          | **L, unverified**                                 |
| PRODID, UID stability, ETag                | An old sample shows PRODID `-//Airbnb Inc//Hosting Calendar 0.8.8//EN`. UID stability across alterations, and support for ETag or If-Modified-Since, are unknown.                                                            | Community thread (now redirects)                                                                                                                                                      | Unverified                                        |
| Phone digits after anonymisation           | Hosts reported in Sep 2025 that Airbnb was starting to anonymise US host and guest phone numbers. One host was told the real last 4 digits stay in iCal; some hosts use them as door codes.                                  | [AirHostsForum](https://airhostsforum.com/t/airbnb-anonymizing-host-and-guest-phone-numbers/63664)                                                                                    | L                                                 |
| How often other sites read Airbnb's export | The receiving site decides. Vendors report 2–6 h, sometimes only once a day. Stale "2-hour sync" claims are wrong.                                                                                                           | Airbnb 99, [teardown](https://www.duskolicanin.com/blog/how-airbnb-ical-sync-works-teardown-2026)                                                                                     | M                                                 |
| Cancellations                              | Beds24 treats a booking that drops out of the feed as cancelled.                                                                                                                                                             | Beds24                                                                                                                                                                                | M                                                 |

### 2.6 Host exports

**Earnings / transaction CSV** (H for the steps; L for the columns)

- **Path:** Today > Menu > Earnings > Upcoming or Paid. Filter by listing, payout method and dates, then Get report and configure the fields ([Airbnb 3632](https://www.airbnb.com/help/article/3632), verified).
- **Contents:** transaction history, earnings, host service fees, cleaning fee, gross earnings and taxes withheld. **No column list is published.**
- **Historical layout** (partly corroborated, possibly stale): Date, Type, Confirmation Code, Start Date, Nights, Guest, Listing, Details, Reference, Currency, Amount, Paid Out, Host Fee, Cleaning Fee, Gross Earnings, Occupancy Taxes. The [Tehama County guide](https://tehama.gov/wp-content/uploads/2024/08/TOT-AirBnB-Instructions-24.08.21.pdf) refers to "Column O – Gross Earnings" and "Column K – Amount".
- **Type values** confirmed by [VRPlatform](https://docs.vrplatform.app/guides/integrate/airbnb-deposit-imports): Payout, Reservation, Adjustment, Resolution Payout, Resolution Adjustment, Cancellation Fee. "Pass Through TOT" is unverified.
- **Row grouping:** activity rows are grouped under the preceding **Payout** row (confirmed).
- **Reported problems:** files with no header row, mixed date formats, mostly empty fields (community posts, now unreadable). The configurable report may rename columns.
- **Finances role:** team members with the Finances permission can create these reports ([Airbnb 2513](https://www.airbnb.com/help/article/2513)), but the page says creating new hosting teams is currently disabled.

**Reservations CSV**

No help article documents one today. Community posts say it was removed, but those threads now redirect and cannot be read. **Treat it as unavailable** (L).

### 2.7 What we build now (Airbnb)

**Import:**

- The host pastes the export URL for each listing.
- Classify `Reserved` as a booking. Classify `Airbnb (Not available)` or `Not available` as a block, through configurable rules because the string is unverified.
- Parse the confirmation code from the Reservation URL and store an HMAC of it, so Phase 2 CSV joins still work.
- **Drop the last 4 phone digits by default.** Hosts can opt in, for example for door codes.

**Horizon and status handling:**

- Respect the 365-day horizon and mark end dates cut off at the horizon as provisional.
- Treat pending and ghost blocks as blocks.
- Warn about Luxe listings and about availability windows that are not "All future dates".

**Export:**

- One `.ics` URL per destination. Tell the host Airbnb pulls it about every 3 h.
- Our feed horizon should be 18–24 months, because Airbnb imports up to 2 years.
- **Test whether Airbnb honours our block-type events** ("limit reached", manual blocks), given its "may or may not" wording, before promising cap enforcement on Airbnb.

**Phase 2:** earnings CSV importer, joined to iCal stays by confirmation code.

**Never:** request Airbnb credentials, automate the host's session, or use the API.

---

## 3. Booking.com

### 3.1 Official API: status and requirements

**Status of onboarding** (H, verified)

- [connect.booking.com](https://connect.booking.com/) (fetched 2026-10-18) says onboarding of new connectivity providers is paused until further notice. It gives no reopening date and has no application form. A search index dates the notice to roughly late 2022 (L).
- Its FAQ adds that Booking.com **does not accept direct API connections from individual properties**. So a host cannot obtain credentials and hand them to us.

**API surface** ([docs](https://developers.booking.com/connectivity/docs), H)

- APIs: Connections, Contracting, Credit Card Status, Property, Contacts, Rooms, Facilities, Charges, Content, Photo, Licences, Rates & Availability, Reservations, Reservations Recovery, Payments, Payments by Booking Onboarding, Connectivity Notification Service, Request to Book, Promotions, Room type/rate plan management, Messaging, Guest Review, Opportunities, Reporting, Property scores, Market Insights.
- Formats: B_XML and OTA 2003B XML, **plus JSON/RESTful APIs**. The rate-limit table lists PUT, which corrects an earlier claim that every call is a POST.
- Hosts: non-PCI calls go to `supply-xml.booking.com`, PCI reservation calls to `secure-supply-xml.booking.com`. TLS 1.2.

**Onboarding requirements**

- The official text names only unpublished "specific onboarding requirements". The docs do say partners must support all accommodation functionality, provide real-time rates and availability, and load at least a full year of rates and availability (H).
- Secondary sources add PCI and PII compliance and a regional minimum number of properties (L). [Supergood](https://supergood.ai/api-report-card/booking-com) is not independent: it relies on elfsight and AltexSoft (2019) and sells an unofficial API layer.

**Going live** ([going_live](https://developers.booking.com/connectivity/docs/going_live), H)

- Each API is cleared by certification (test requests reviewed by Connectivity Support) or by self-assessment.
- PCI DSS attestation is required for Reservations and Payments.
- PII compliance is required for Content, Contacts, Messaging, Reservations, Reporting, **Guest Review, Opportunities and Property Details** (the last three were corrected in).
- Booking.com recommends a few weeks of beta.
- No fee or timeline is published. Rentals United, a vendor, estimates 12–18 months to build from scratch, without citing a source (L).

**Status:** **Not available / future.**

### 3.2 Authorization model

**Provider authentication** ([token auth](https://developers.booking.com/connectivity/docs/token-based-authentication), H, verified)

- Machine accounts created in the Connectivity Portal.
- The client ID and secret are exchanged for a JWT that lasts 1 h; up to 30 tokens per hour; sent as Bearer.
- Basic (credential-based) machine accounts were deprecated on 30 Jun 2025 and sunset on 31 Dec 2025. A JWKS endpoint was added on 11 Nov 2025.
- The roadmap makes token auth mandatory for Connectivity Notification Service push, with 90-day secret rotation. Treat this as roadmap only: the changelog has **no entries after 23 Jun 2026**.

**Property authorisation** ([Connections API](https://developers.booking.com/connectivity/docs/connections-api/connections-overview), H)

- The host goes to Extranet > Account > Connectivity provider (the connect.booking.com FAQ calls it "Account > Channel Manager"), selects the provider, and chooses connection types.
- Connection types: Reservations, Rates and Availability, Guest reviews, Reporting, Content, Photos, Promotions, Messaging, Performance data and insights, Payments by Booking.com onboarding.
- This creates a pending request, which the provider accepts or rejects through the Connections API. There is no OAuth.

**Exclusivity claims**

- "Only one provider per listing" and "iCal must be removed first" come from a vendor ([Hospitable](https://help.hospitable.com/en/articles/16984524-disconnect-another-provider-before-connecting-hospitable), M). The official docs are silent on both.
- "Some accounts need an Extranet upgrade" and "the old connection is not deactivated immediately" are unverified.

**Tiers** (vendor-reported, M)

- Standard (where every new provider starts), Advanced, Premier (about the top 10–15%) and Premier Plus (new in 2026).
- Points come from business value, features implemented, connection quality and engagement.
- 600+ providers in total.

### 3.3 Operations and recent changes

(H, verified unless noted)

| Item                    | Detail                                                                                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Messaging API           | v1.2 released 22 Jul 2025. The `messaging-auth` endpoint was sunset on 15 Dec 2025. A move to push via the Connectivity Notification Service is on the roadmap for Q2 2026; not confirmed as shipped (the changelog has no entries after 23 Jun 2026). |
| Guest Review API        | Retrieve reviews and scores, post replies. **Internal use only**: reviews may not be shown publicly.                                                                                                                                                   |
| Promotions              | Percentage discounts only. "New Property Deal" added 12 May 2026.                                                                                                                                                                                      |
| Request to Book (Homes) | Breaking change; beta ran 4 May – 4 Jun 2026.                                                                                                                                                                                                          |
| Reservations            | Add-ons removed 14 Oct 2025. Requests must be ≥20 s apart (7 Jan 2025). Guest phone numbers to be removed for newly onboarded properties with undecided status (roadmap). Legacy payment bugs will not be fixed (23 Jun 2026).                         |
| Payments                | Payments by Booking Onboarding API and Credit Card Status API released 12 May 2026. Payments API v1.1 became the default on 1 Jun 2026. A Bank Transfer Reconciliation API is on the roadmap for Q4 2026.                                              |
| Sunsets                 | OTA_HotelProductNotif v1.0 sunset 1 Sep 2026. **Some deprecated Content API endpoints ("Legacy Content API", HDCN) and the House Rules endpoints** sunset 31 Dec 2026. _Corrected: not the whole Content API._                                         |

### 3.4 Fees and terms restrictions

- No certification fee is published. Commission is charged monthly by invoice.
- Guest Review data is internal-use only.
- The Reservations and Payments APIs bring PCI scope.
- **The Affiliate / Demand API is not a substitute.** It sells Booking.com inventory and requires a Managed Affiliate Partner contract (corrected; it is not self-serve).
- Booking.com's [privacy statement (Aug 2026)](https://www.booking.com/content/privacy.html) says connectivity providers act for the property, which fits our role as processor.
- The General Delivery Terms sit behind a login. We do not know whether they restrict hosts from sharing iCal or guest data with processors (open question).

### 3.5 iCal behaviour

| Aspect                 | Behaviour                                                                                                                                                                                                                                                                                                                                                                      | Source                                                                                                                                                                                                                                                 | Conf.                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Eligibility            | Extranet > Rates & Availability > Sync calendars. Only for **≤20 room types with ≤1 unit each**. **Not offered if XML connectivity (a PMS or channel manager) is connected**: the feature is hidden. Not available for every property type. Needs an Extranet user with Rates & Availability permission. Multi-unit room types qualify only if split into separate room types. | [Partner Help snippet](https://partner.booking.com/en-us/help/rates-availability/extranet-calendar/syncing-your-bookingcom-calendar-third-party-calendars), [FutureStay](https://www.futurestay.com/read/how-to-sync-airbnb-and-booking-com-calendars) | M                                |
| Mutual exclusivity     | iCal and a connectivity provider cannot both be used on a property. So hosts on any channel manager, including a future Channex Connected mode, lose iCal.                                                                                                                                                                                                                     | FutureStay, Hospitable                                                                                                                                                                                                                                 | M                                |
| Export link            | `https://ical.booking.com/v1/export?t=<token>`, **no `.ics` suffix**, one per room or unit. An older `admin.booking.com` form redirects to it.                                                                                                                                                                                                                                 | FutureStay                                                                                                                                                                                                                                             | M                                |
| Export options         | "Booked dates only" or "booked + closed dates". The adversarial pass could not verify this, but [Holidu's help](https://www.holidu.co.uk/help/host/managing-your-listings/how-do-i-configure-an-icalsync-to-connect-my-calendar-with-other-platforms) independently tells hosts to choose "Booked + Closed dates".                                                             | Partner Help snippet, Holidu                                                                                                                                                                                                                           | M                                |
| Event contents         | Blocked date ranges only. No guest names, contact details, prices, messages or reliable reservation IDs.                                                                                                                                                                                                                                                                       | FutureStay                                                                                                                                                                                                                                             | M                                |
| SUMMARY text           | Reported as `CLOSED - Not available` (2023 forum). Whether booked dates can be told apart from closed dates is also unknown.                                                                                                                                                                                                                                                   | [MotoPress forum](https://motopress.com/forums/topic/channel-manager/page/4/)                                                                                                                                                                          | **L, unverified**                |
| Import refresh         | Booking.com says sync is not real-time and to allow up to 2 hours; there is an "Import now" button (as quoted by FutureStay). An older community post says 3 times a day. A vendor blog says 2–6 h. A "gaps up to ~3 h" figure was misattributed: it refers to Airbnb.                                                                                                         | FutureStay, [RentTools](https://renttools.io/blog/airbnb-calendar-not-syncing)                                                                                                                                                                         | L, conflicting                   |
| Importing **our** feed | One plugin vendor reports that since about Mar 2025, Booking.com rejects iCal URLs hosted on personal or SaaS sites as "invalid", accepting only OTA sources (Airbnb, Vrbo, TripAdvisor, Expedia, Trip.com). No Booking.com statement exists.                                                                                                                                  | [wpbookingcalendar FAQ](https://wpbookingcalendar.com/faq/sync-issue-with-booking-com/)                                                                                                                                                                | **L, single source, unverified** |

### 3.6 Host exports

| Export                  | Path                                                                                        | Format                                              | Contents                                                                                                                                                             | Conf.                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reservation list        | Extranet > Reservations; filter by booking, arrival, departure or stay date                 | XLS (sometimes CSV)                                 | Booking number, guest/booker name, stay dates, room, status, booking date, total price, commission. **Exact headers, localisation and range limits are unverified.** | L–M ([Partner Help snippet](https://partner.booking.com/en-us/help/first-steps/first-reservations/reviewing-information-about-reservations-made-your-property)) |
| Reservation statement   | Finance > Reservation statements (also Finance > Invoices > View statement)                 | XLS/CSV                                             | The reservations behind each monthly commission invoice                                                                                                              | M ([snippet](https://partner.booking.com/en-us/help/commission-invoices-tax/invoices/reviewing-your-reservation-statement))                                     |
| Payout information      | Finance > Payout information (Payments by Booking)                                          | PDF/CSV, per period; monthly documents also emailed | Payouts                                                                                                                                                              | M                                                                                                                                                               |
| Daily payout CSV        | Emailed to US/Canada property-management companies                                          | CSV                                                 | Daily payout statements                                                                                                                                              | M ([snippet](https://partner.booking.com/en-gb/help/policies-payments/payment-products/payments-faqs-property-management-companies-us-and-canada))              |
| Auto-emailed statements | Payout statements sent to up to 5 email addresses (possible input for an ingestion mailbox) | —                                                   | —                                                                                                                                                                    | **L, unverified**                                                                                                                                               |

Menu labels vary by market. There is no API for any of these exports. Automating the downloads would mean browser automation, which is excluded.

### 3.7 What we build now (Booking.com)

**Import:**

- Accept the export URL without requiring a `.ics` suffix.
- If the host can choose "booked only" for the feed they give _us_, treat its events as reservations. Otherwise classify them as "unavailable" (could be a booking or a block). The option itself still needs verifying.

**Eligibility at onboarding:**

- If the host cannot find Sync calendars, they probably have an XML provider, multi-unit room types or >20 room types.
- Explain this and fall back to manual entries.

**Export to Booking.com:**

- Offer it, but **warn that Booking.com may reject the URL**. Test on a real listing in week 1.
- If rejection is confirmed: alert-only for Booking.com, plus guided manual closing when a cap is reached.

**Show lag:** "about 2 h, not real-time" (secondary source).

**Phase 2:** importers for the reservation list, reservation statements and payout CSV. Joins use dates and room, because iCal carries no ID.

---

## 4. Vrbo / FeWo-direkt

FeWo-direkt is Vrbo's brand for Germany, Austria and Switzerland. It uses Vrbo's calendar tooling, so everything below applies to it too (M).

### 4.1 Official API: status and requirements

**Vrbo Connectivity Partner Program** ([Vrbo connectivity](https://partner.expediagroup.com/en-us/industries/vacation-rentals/vrbo-connectivity-solutions), M, verified)

- About 100+ software providers (PMSs and channel managers).
- Integrated software updates rates, availability, bookings and content.
- Tiers: **Elite and Preferred**.
- Rated on traveller experience, integration depth, connection reliability, client performance and engagement with Vrbo.
- **No public application route for new software providers.** The forms on vrbo.com/p/pm-intake and /p/onboard are for property managers connecting software they already use.

**Corrections from verification**

- The "Integrated" tier belongs to Expedia's _lodging_ Connectivity Provider Guide, not to Vrbo.
- Vrbo and Expedia lodging connectivity look like **separate programs**: the lodging hub, CPP and License Agreement never mention Vrbo. Do not assume connectivitypartner@expediagroup.com is the way into Vrbo.

**API surface** (vendor claims; [NextPax](https://nextpax.com/resources/nextpax-officially-announced-as-preferred-partner-of-vrbo-for-2026), [Hostaway](https://www.hostaway.com/blog/vrbo-elite-partner/), [OwnerRez](https://www.ownerrez.com/blog/ownerrez-wins-vrbo-elite-status-6th-year-in-a-row), M)

- Moving to GraphQL for content and onboarding, promotions (including member-only deals), licence management, property status, messaging and reviews.
- Vrbo's API docs are not public.

**Status:** **Not available / future.**

### 4.2 Authorization model

**Connecting certified software** ([Vrbo help](https://help.vrbo.com/articles/Connecting-your-software-to-HomeAway), H)

The host needs:

- the connectivity provider and the software account ID;
- the number of listings;
- **a credit card on file**;
- Vrbo enabled as a channel in the software;
- a payment processor and currency;
- a tax ID where required.

Listing minimums:

- headline ≥20 characters;
- description ≥400 characters;
- ≥1 bedroom and ≥1 bathroom;
- ≥6 photos;
- a valid address;
- a cancellation policy.

Self-service SSO onboarding usually completes within 24 h. Through an account manager it takes up to 5 business days.

**One calendar owner** ([Hospitable](https://help.hospitable.com/en/articles/8890452-vrbo-s-limitations-when-connected-to-another-property-management-software), L–M)

- When another PMS is connected, Vrbo puts a second tool into "Calendar Restricted" mode: it receives reservations and can message guests, but cannot push prices or availability.
- Removing a PMS connection needs Vrbo support and can take up to 2 weeks.
- Users reported a partner-support queue (one cited position 173) and a partner-connection upgrade not yet available for properties created before July 2020.
- Hospitable requires 2FA on the host's Vrbo account.

**Channex's Vrbo route:** the host enters their Vrbo username and password plus an SMS 2FA code ([Channex](https://docs.channex.io/channel-mapping-guides/vrbo.md), H). This **conflicts with our no-OTA-passwords rule**, and Vrbo has not confirmed that it authorises this flow.

### 4.3 Operations

Through certified software, according to vendors (M):

- availability, pricing, restrictions, content, reservations and messaging;
- promotions, automatic guest reviews, import of Vrbo reviews;
- cancellation requests;
- "Sourced by Expedia" attribution.

Hostaway's API marks Vrbo reservations as `channelId` 2002 = "homeaway".

### 4.4 Fees and terms

- Listing on Vrbo is free. Per booking, Vrbo charges a 5% commission plus 3% payment processing ([Expedia VR](https://partner.expediagroup.com/en-us/industries/vacation-rentals), M).
- Expedia Group says small portfolios do not need a connectivity provider and suggests one above 10 properties.
- When software is connected, the host collects guest payments and remits taxes unless they use Vrbo Payments. **Payment data may therefore live in the host's own payment processor rather than in Vrbo's reports** (H).

### 4.5 iCal behaviour

| Aspect             | Behaviour                                                                                                                                                                                                                                                                                                                                          | Source                                                                                                                                                                                              | Conf.       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Import eligibility | **Only properties managed in the Owner Dashboard or app.** Properties managed through a third-party PMS cannot import.                                                                                                                                                                                                                             | [Vrbo import](https://help.vrbo.com/articles/How-do-I-import-my-iCal-or-Google-calendar)                                                                                                            | H, verified |
| Export eligibility | Any live property can export, but Expedia's 2023 one-pager says only partners using the Dashboard can sync calendars. **Export is therefore probably unavailable for listings connected to software.**                                                                                                                                             | [Vrbo export](https://help.vrbo.com/articles/Export-your-reservation-calendar), [one-pager](https://host.expediagroup.com/content/dam/unified/partner/documents/one-pagers/iCal_onepager_en-us.pdf) | H / M       |
| Import limits      | Up to 5 imported calendars per property, names ≤30 characters. Shows the next 365 days. Path: Calendar > Settings > Availability > Calendar sync > Connect calendars > Import. Change `webcal` to `https` if needed.                                                                                                                               | Vrbo import                                                                                                                                                                                         | H, verified |
| Import refresh     | The Owner app syncs every 30 min and has a manual refresh. "Up to 20 min" in the Dashboard is the delay before a _new_ import first appears, not a refresh interval (corrected). Third parties report 60 min to 2 h; OwnerRez says 30 min to a couple of hours. **Plan for 30–120 min.**                                                           | Vrbo import, [OwnerRez](https://www.ownerrez.com/support/articles/channel-management-vrbo-api-vs-vrbo-non-api)                                                                                      | M           |
| Export options     | Optional toggle to include tentative bookings; Vrbo says to use it **only for private calendars, never for other booking sites**. A downloadable file is offered for tools that cannot subscribe to a URL. **Re-importing Vrbo's own calendar into Vrbo can cause payment issues.**                                                                | Vrbo export                                                                                                                                                                                         | H           |
| Event contents     | Undocumented. Old forum posts say SUMMARY carries `Reserved` or `Tentative` instead of a STATUS flag (2016, L). Lodgix (2023) says the feed includes the guest name. OwnerRez says its iCal-only Vrbo setups need its "Channel Bridge" tool to get name, email or financial details. **Treat the feed as dates only; guest names are unreliable.** | [Lodgix](https://support.lodgix.com/en/articles/3323731-calendar-sync-for-vrbo), OwnerRez                                                                                                           | L           |
| Quirks             | Cancellations may linger in the feed, and the feed may be cached for about 2 h (a GitHub planning note with no source, L). A misconfigured FeWo-direkt export/import pair can bounce the same booking back and forth (Beds24). OwnerRez says iCal must **never run alongside a Vrbo API connection**.                                              | OwnerRez                                                                                                                                                                                            | L–M         |

### 4.6 Host exports

| Export            | Path                                                                                            | Format      | Fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Conf.                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Payment history   | Owner Dashboard > Payments > Payment history. Filter by check-in/out dates; batch large ranges. | Download    | **Columns vary by setup.** Can include RefID, Payout ID, Reservation ID, Property ID, Check In, Check Out, Number of Nights, Source, Subscription Model (PPS/PPB), Guest Name, Payment Method, Payment Date, Disbursement Date, Payment Type, Paid By Guest, Taxable/Non-Taxable Revenue, Tax, Service Fee, Your Revenue, Currency, Refundable Deposit, Commission, VAT on Commission, Payment Processing Fee, Deposit Amount, Stay Tax We Remit / You Remit, Payable To You, Payout | H, verified ([help](https://help.vrbo.com/articles/How-do-I-export-my-payment-details))        |
| Payout summary    | Payments > Statements and reports > Payout summary. Filter by payouts or stays.                 | CSV/XLS     | All bookings used to calculate gross bookings, deductions and payouts. **Columns not listed.**                                                                                                                                                                                                                                                                                                                                                                                       | H ([help](https://help.vrbo.com/articles/How-do-I-view-my-payout-summary))                     |
| Bank deposits     | Bank deposits tab                                                                               | CSV         | Account name, reference number, payout date, total payout and currency, Property ID, Unit ID, property address, Reservation ID, traveller first and last name, per-booking payout (including refunds and debits), and payout currency before Payoneer conversion                                                                                                                                                                                                                     | H, verified ([help](https://help.vrbo.com/articles/What-is-the-Bank-deposit-report))           |
| Stay Tax report   | Reservation Manager > Financial Reporting (per a 2024 county guide; menus may have changed)     | XLS/PDF/CSV | Last column: "Your taxes, local currency"                                                                                                                                                                                                                                                                                                                                                                                                                                            | L ([Tehama](https://tehama.gov/wp-content/uploads/2024/08/TOT-VRBO-Instructions-24.08.21.pdf)) |
| Reservations list | No documented export                                                                            | —           | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | M (absence claim, unconfirmed)                                                                 |

None of these exports has an API; all are manual downloads.

### 4.7 What we build now (Vrbo)

**Import:**

- Ingest the export URL and treat its events as dates only.
- Classify `Reserved` as a booking and `Tentative` as a hold, through configurable rules.
- Never depend on guest names or IDs.

**Destination feeds:**

- **Exclude Vrbo tentative holds by default**, following Vrbo's guidance. The host can configure this.
- Never send Vrbo-origin events back into Vrbo's import (echo, payment issues).

**Onboarding:**

- Detect PMS-managed listings ("I can't find Import") and explain that iCal is unavailable for them.
- Show a lag of 30–120 min.

**Phase 2:**

- Importers for Payment history, Payout summary and Bank deposits.
- Join to iCal stays by property + dates. The Reservation ID exists only in the CSVs.

---

## 5. Expedia Partner Central (non-Vrbo lodging)

### 5.1 Official API: status and requirements

**Lodging connectivity hub** ([Expedia lodging](https://developers.expediagroup.com/supply/lodging), H, verified)

- Open only to software companies: PMSs, channel managers and CRSs.
- **Not accepting direct connections from individual properties.**
- Onboarding steps: contact Expedia (connectivitypartner@expediagroup.com), review PCI compliance and the License Agreement, consult the connectivity team, develop, test and soft-launch, then go live.
- No self-serve sign-up and no public sandbox.

**Connectivity Partner Program 2026/27** ([CPP](https://developers.expediagroup.com/supply/lodging/cpp/overview), H, verified)

- Minimum requirements:
  - system type "Property Distribution Software";
  - an Availability/Rates API with Expedia Traveler Preference support;
  - a Booking Retrieval/Notification API with virtual card and Value Add Promotion support;
  - PCI where relevant;
  - acceptance of the License Agreement.
- Tiers: Elite and Preferred. 2026 is the measurement year.
- Deadlines: capability certification requests by 30 Sep 2026, certification completed by 27 Nov 2026, optimisation initiatives by 11 Dec 2026. Tiers announced Q1 2027.
- Acceptance is at Expedia's sole discretion.
- A "Find out if you're eligible" form asks only for an email address.

**Status:** **Not available / future.**

### 5.2 Authorization model

The property selects a connectivity provider in Partner Central. Through Channex: Rooms and Rates > Connectivity Settings, with 2FA required ([Channex Expedia](https://docs.channex.io/channel-mapping-guides/expedia.md), H). The API key may not be shared.

### 5.3 Operations

([updates](https://developers.expediagroup.com/supply/lodging/updates), H)

- **XML APIs:** Availability and Rates; Availability, Rates and Inventory; Booking Notification; Booking Retrieval and Confirmation; Product; Property; Image; Deposit; PARR.
- **GraphQL:** messaging (read and send), compliance and regulatory info, property status and details, reservation retrieval and updates.
- GraphQL reservation management went global on 10 Apr 2025: reservation amounts, self-service changes and cancellations, PCI-compliant tokenisation, loyalty and corporate details, and a sandbox with self-certification tools.
- Full docs sit behind connectivityportal.expediagroup.com, which renders no public content.

### 5.4 Fees and terms

([API License Agreement, 1 Sep 2025](https://developers.expediagroup.com/supply/lodging/license), H, verified and corrected)

- The licence is limited, revocable, non-exclusive, non-transferable and non-sublicensable.
- It covers **only properties Expedia has approved in writing**.
- Rates, availability, photos, guest personal data and payment information are Expedia confidential information, usable only to perform the agreement.
- Partners must adopt new API versions at their own cost.
- **Termination:** either party may terminate on 30 days' notice. Immediate suspension applies only to Program participation (Exhibit A). Expedia can **revoke the API key at any time** (§3(a)).
- Program financial incentives are paid quarterly. Partners can leave the Program on 14 days' notice.
- No fees unless Additional Terms say otherwise. Washington State law applies.
- Demand-side programs (Rapid API, White Label Travel Platform, TAAP) sell inventory and are irrelevant here.

### 5.5 iCal behaviour

| Aspect       | Behaviour                                                                                                                                                                                                                                                       | Source                                                                                                                                                           | Conf.          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Export path  | Rooms and Rates > Room types and Rate plans > Connect calendars > Export Expedia Group calendar > Create link (Chekin, stale). Or Rooms & Rates > … > Manage linked calendars > Create link (Fursat, undated). Either gives a `.ics` URL per room type or unit. | [Chekin](https://support.chekin.com/en/finding-your-ical-link-chekin-help-center), [Fursat](https://getfursat.com/guides/where-to-find-expedia-ical-export-link) | L              |
| Self-serve?  | Uplisting (updated about May 2026) says the link must be **requested per listing from the account manager or support**, so it may not be uniformly self-serve.                                                                                                  | [Uplisting](https://support.uplisting.io/en/article/expedia-1ghudfv/)                                                                                            | L, conflicting |
| Import       | Undocumented in the Vrbo research. One guide mentions "Manage Connected Calendars".                                                                                                                                                                             | Chekin                                                                                                                                                           | L              |
| Format       | A 2019 forum report said an export link returned XML instead of iCal (stale).                                                                                                                                                                                   | MotoPress                                                                                                                                                        | L              |
| Refresh      | Unknown                                                                                                                                                                                                                                                         | —                                                                                                                                                                | —              |
| Who can list | Private residences and single units are redirected to Vrbo (third-party). An independent whole-home host reaches Expedia.com through Vrbo distribution (Vrbo listings reach Expedia and 70k+ B2B partners).                                                     | [EPC sign-up](https://apps.expediapartnercentral.com/en_US/list), [Expedia VR](https://partner.expediagroup.com/en-us/industries/vacation-rentals)               | M              |

### 5.6 Host exports

Not researched.

### 5.7 What we build now (Expedia)

- Generic iCal import of an EPC export link, if the host can obtain one. Label it "unverified" in the UI.
- Do not promise import into EPC.
- Whole-home hosts should connect Vrbo instead.
- No API work.

---

## 6. Long-tail platform notes

| Platform                      | Key facts and quirks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Conf. |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Agoda**                     | Path: Partner Portal > Calendar > Calendar connections. The article never uses the word "iCal". **Raising a room type above 1 unit may automatically disable the connection.** Manual "Refresh connections" button ([Agoda](https://partnerhub.agoda.com/tr-tr/?p=103279)). Delete Agoda iCal imports **before** connecting a channel manager, or they can overwrite its inventory. Once a channel manager is connected, the iCal settings may be hidden and only an Agoda representative can remove them. Reservations confirmed >90 days before linking are not imported ([AirHost](https://support.airhost.co/en/articles/9000653-channel-agoda-channel-creation-synchronization-specifications)). Through Channex, the property needs its own direct Agoda contract and must enable channel-manager mode in YCS. | H / M |
| **Google Vacation Rentals**   | Free for professional managers. Under 500 properties, Google strongly recommends an approved connectivity provider ([eligibility](https://support.google.com/hotelprices/answer/12564561)). To become a connectivity partner you must already handle rates and availability for at least one manager. You need a listing feed, a price feed (one RoomData per unit, inventory 1 or 0), a landing page that accepts property, dates and guests, a URL and ≥5 images per listing, and a passing Price Accuracy Score ([partner](https://support.google.com/hotelprices/answer/12567939)). Small vendors (Channex, Beds24, Hostex, Hospitable, OwnerRez, Uplisting, Tokeet, Fewo.cloud, Roomadmin.pl, Lodgify, Zeevou) are on the [partner list](https://support.google.com/hotelprices/answer/10224602?hl=en).         | H     |
| **Holidu**                    | Documented sources: Airbnb, Booking.com, Vrbo/HomeAway, FeWo-direkt, Expedia, Google Calendar (about once a day), Smoobu and eviivo. Octorate and Wubook are export-only. Not supported: Rentals United, Kigo, TripAdvisor, Siteminder, Homerez, Belvilla. **Booking.com must be set to "Booked + Closed dates"**, and Airbnb covers today + 364 days. Holidu recommends a test block ([help](https://www.holidu.co.uk/help/host/managing-your-listings/how-do-i-configure-an-icalsync-to-connect-my-calendar-with-other-platforms)).                                                                                                                                                                                                                                                                                | H     |
| **Hipcamp**                   | Two-way sync per unit through External Calendars. Live listings only, desktop only. Activation can take a few hours. Hipcamp syncs just before a new Hipcamp booking is placed ([help](https://support.hipcamp.com/hc/en-gb/articles/360038626112)). API integrations exist only with listed partners (Channex, MyAllocator, Cloudbeds, Firefly, Mews, Newbook, RMS, Staylist, ResNexus).                                                                                                                                                                                                                                                                                                                                                                                                                            | M     |
| **Plum Guide**                | Import and export (Listings > Edit home details > Calendar). Plum Guide **requires automated sync with every platform** the home is listed on, and cancellations caused by inaccurate calendars may incur a fee ([import](https://help.plumguide.com/en/articles/4684255-calendar-sync-how-to-import-calendars-from-other-platforms-using-ical-links), [export](https://help.plumguide.com/en/articles/4839088-calendar-sync-how-to-export-your-plum-guide-calendar-link-to-other-platforms)). Its help still mentions TripAdvisor iCal, which is out of date.                                                                                                                                                                                                                                                       | M     |
| **Glamping Hub**              | Calendar-sync tab per unit. Listed sources: Airbnb, Flipkey (defunct), Google Calendar, Vrbo/HomeAway, MyAllocator. Refreshes 6×/day ([MyAllocator](https://myallocator.cloudbeds.com/hc/en-us/articles/360023523994-connecting-glamping-hub-to-myallocator)). Host fee 4–11%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | M     |
| **Interhome / atraveo**       | atraveo owners moved to the Interhome Home Owner Portal. Existing imports were carried over, grouped as "inventory.atraveo". Imported bookings show as unavailable after about 60 min ([atraveo](https://guide.atraveo.com/en/article/ical); read through search extracts only).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | L     |
| **Furnished Finder**          | Imports only Airbnb or Vrbo domains; generic iCal is not supported; syncs within about 24 h. No export and no API ([Furnished Finder](https://support.furnishedfinder.com/hc/en-us/articles/35107733754779-How-Do-I-Link-Another-Calendar)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | M     |
| **Tripadvisor**               | Direct vacation-rental booking stopped in Sep 2024; check-ins on or after 1 Nov 2024 were cancelled and refunded. Affects FlipKey, Holiday Lettings and Niumba ([Rental Scale-Up](https://www.rentalscaleup.com/tripadvisor-shuts-down-vacation-rental-bookings/)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | H     |
| **HomeToGo / Casamundo**      | No iCal evidence. Through OwnerRez: sign a connection form, onboard with a Connection Manager (about 2 weeks), sync 6×/day. Requirements: ≥10 photos, ≥700-character description, 18 months of prices and availability, instant booking only. HomeToGo has charged commission on guest cancellations since Apr 2025 ([OwnerRez](https://www.ownerrez.com/support/articles/channel-management-api-integrations-hometogo-setup-connecting)). Rentals United lists a 14–15% commission. Smoobu says hosts can now self-list directly (unverified).                                                                                                                                                                                                                                                                      | M     |
| **Marriott Homes & Villas**   | Approved professional managers only, through an interest form and vetting. Reached through Rentals United, eviivo, Avantio, Beds24 or Tokeet. No one-night stays (Beds24). No iCal ([RU](https://rentalsunited.com/blog/homes-villas-by-marriott-how-to-get-your-properties-listed/)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | L–M   |
| **Trip.com**                  | Rentals United (minimum 1 property, about 6 weeks), NextPax (since 2020), RateGain/RateTiger. Host iCal not found, but the research stopped before it could be confirmed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | L     |
| **Misterb&b** (not in matrix) | iCal import/export once a property is live. Echoed blocks may arrive as `SUMMARY:BLOCKED` ([Hostaway](https://support.hostaway.com/hc/en-us/articles/4406512103579-How-to-connect-to-MisterBnB), single source).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | L     |
| **Belvilla, Novasol / Awaze** | Agency model. No self-serve host iCal found; Holidu lists Belvilla as not compatible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | L     |

---

## 7. Third-party connectivity layers

These layers hold the OTA partnerships. Building on them makes Stayledger the host's channel manager or PMS for that property.

| Layer              | Self-serve vs partner                                                                                                                                                                                                                            | Auth and tech                                                                                                                                                                                                                                                                                                         | Published pricing                                                                                                                                                                                                                                                                                                                                                                    | Limits and webhooks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | OTA coverage and status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Key constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Replacement or add-on                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Channex**        | Free self-serve staging, no card or sales call. **Production after Channex self-certification**: 14 scenarios, task IDs submitted by Google Form, then a live screen-share review. Certification fee is $0; no published timeline. (H, verified) | API key; JSON REST; OpenAPI. White-label UI, API and docs. Channel IFrame embeds the mapping screen, so hosts never need a Channex login. Sells **only through software partners**.                                                                                                                                   | $130/mo platform fee + $0.50 per vacation-rental unit (dropping to $0.45 / $0.40 / $0.30 at 2k / 4k / 7k units). Chat & Reviews add-on: +$0.50/unit. $1/mo per duplicate connection. $0.10 per rate plan above 10. $0.02 per Stripe tokenisation. Only active connections are billed; billed monthly in advance; 30 days' notice; excl. VAT. ([pricing](https://channex.io/pricing)) | "20 ARI total per minute" plus 10 price/restriction and 10 availability requests per minute per property (wording is ambiguous); 429 when exceeded; payloads ≤10 MB. HMAC-SHA256 signing (optional). Up to 11 retries on 5xx over about 24 h; delivery can be out of order. Poll booking revisions every 15–20 min. `non_acked_booking` fires after 30 min. ([limits](https://docs.channex.io/api-v.1-documentation/rate-limits.md), [webhooks](https://docs.channex.io/api-v.1-documentation/webhook-collection.md)) | **Airbnb** Preferred+: OAuth link valid 2 h, one connection per Airbnb account. **Booking.com**: the property selects Channex and accepts the XML Service Agreement. **Expedia**: Partner Central with 2FA. **Agoda**: needs a direct Agoda contract. **Vrbo**: the host enters their username and password plus SMS 2FA; no messages or reviews; drops when the password changes; official partner status **unconfirmed** (the integrations directory lists Vrbo on the WhiteLabel plan). 77 channels in total; listed by Google VR and Hipcamp. | Listings must already exist: **no listing creation, photos or amenities until a 2027 roadmap target**. Airbnb: arrival-based minimum stay only, 1 rate plan per listing, "Unavailable by Default" incompatible, restricted lead-time and notice values. **Testing needs real, live Airbnb listings**; fake listings risk an account block. The Customer Agreement never names Airbnb, and §18.2 does not guarantee any connection will continue. Certification requires delta updates (full sync at most once per 24 h), a queue and rate limiter, booking-revision acknowledgement and a webhook endpoint. | **Replacement**                                                                  |
| **Rentals United** | Sandbox on sign-up (lower limits). **Production needs certification plus a commercial agreement**; support sends anyone without an agreement to a Relationship Manager. (H, verified)                                                            | XML over HTTP POST to `Handler.ashx`. API keys have been mandatory for new users since 26 Nov 2025 (switching is irreversible).                                                                                                                                                                                       | PMS, API and white-label pricing unpublished. Host Pro plan from $330/mo (10–50 listings). White label offers a revenue-share option; clients are billed through the PMS.                                                                                                                                                                                                            | 20 concurrent requests. Reservation listing at most 1 call/min. **Reservation webhooks (RLNM) are not retried**, so poll about every 10 min.                                                                                                                                                                                                                                                                                                                                                                          | 90+ channels, including Booking.com, Airbnb (Preferred in 2025, Preferred+ on the current page), Vrbo (self-reported Elite, year unconfirmed), Expedia messaging, HomeToGo/Casamundo, Trip.com and Marriott H&V.                                                                                                                                                                                                                                                                                                                                  | White label is XML-only, requires a content integration, needs a PCI certificate to receive card details, and takes 1–3 months to integrate (RU says about 3 weeks for the basic API). "Mutual SLA" and "each manager needs their own RU account" are **unverified**; an `IsWhiteLabel` flag was added 2026-09-14. **Owned by Guesty, a competitor.** A "VR service provider" sub-user model lets third-party apps read connected managers' properties and reservations.                                                                                                                                    | Replacement (white label); **add-on** for existing RU customers (sub-user model) |
| **NextPax**        | Sandbox and developer portal from day one. One certification with NextPax replaces per-OTA certification. Timelines only through sales. (M, corrected)                                                                                           | Not documented in the research                                                                                                                                                                                                                                                                                        | $3.60 per unit/mo billed annually, or $4 monthly; $350/mo minimum including 50 units. **But the comparison table marks "Supply API (White Label)" as N/A and sends PMS partners to sales, so the real white-label price is unconfirmed.** Extra fees may apply for GDS, third-party platforms and payments.                                                                          | Webhooks not publicly documented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Claims Booking.com **Premier Plus**, Expedia Elite, Airbnb Preferred (confirmed) and Vrbo Preferred 2026. 150+ channels, including Vrbo and Trip.com.                                                                                                                                                                                                                                                                                                                                                                                             | Content, ARI and reservations. Messaging is listed; reviews are not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Replacement                                                                      |
| **Beds24**         | API v2 is self-serve per account (invite code). **Multi-customer use requires the Marketplace, at Beds24's discretion**: apply, sign an agreement, get a partner account and an organisation token. (H, verified)                                | Invite code with scopes (bookings, bookings-personal, bookings-financial, inventory, properties, accounts); it expires in 24 h and its scopes cannot be changed. It is exchanged for a refresh token (expires after 30 days unused) and 24 h access tokens. A read-only long-life token expires after 90 days unused. | API included in every account. From €15.50/mo + €0.55 per channel link; onboarding from €79. The €19/mo "private label" is a booking-page subdomain, **not** an API white label. API white-label pricing is unpublished.                                                                                                                                                             | 100 credits per 5 min by default, shared across tokens; €10/mo for 200. Usage headers: `x-five-min-limit-remaining`, `x-request-cost`. Booking and inventory webhooks; messages arrive through the booking webhook.                                                                                                                                                                                                                                                                                                   | Airbnb Preferred+ (listings and actions); Booking.com actions and reviews; Google VR; Marriott H&V.                                                                                                                                                                                                                                                                                                                                                                                                                                               | **No sandbox** (staging is not a mirror of production). No pictures returned. Sub-accounts can only be created in the control panel, which blocks multi-tenant scale. A guide covers running a PMS on top of Beds24's Airbnb connection; reviews and listing data are read-only.                                                                                                                                                                                                                                                                                                                            | **Add-on** (for Beds24 customers) / replacement (as a backend)                   |
| **Zodomus**        | Free sandbox; register without payment details. Certification not described. (L)                                                                                                                                                                 | Not documented                                                                                                                                                                                                                                                                                                        | €0.50 per listing per channel per month + €0.10 per new reservation; €29/mo minimum (so small accounts effectively pay €29). No setup fee.                                                                                                                                                                                                                                           | Not documented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Booking.com, Airbnb, Expedia, Agoda. **No Vrbo.** Shows a "Booking partner for 2025" badge. Airbnb partner status unverified.                                                                                                                                                                                                                                                                                                                                                                                                                     | Little public detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Replacement                                                                      |

**Tier:** all five layers are **Requires approval** for production use. Each needs the layer's certification and/or a commercial agreement, and Beds24 multi-customer use needs Marketplace approval. Only their staging or sandbox environments (where one exists) are usable today.

Also seen: [BookingPal](https://bookingpal.com/) runs RevPAL ($3 per unit per month + 1.5% of bookings), which works alongside an existing PMS; it has no public developer docs. Smily (BookingSync) has an API v3 and a partner form, and is Guesty-owned since 17 Sep 2026.

---

## 8. PMS public APIs

These let us read a host's existing PMS, with the host's authorisation. The host keeps their PMS and their OTA connections.

| PMS            | Self-serve vs partner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Auth                                                                                                                                                     | Rate limits                                                                                                                                                                              | Webhooks                                                                                                                                                                                                                                                                                    | Plan gating and data                                                                                                                                                                                                                                         | Verdict                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **Hostaway**   | **The customer generates the key** under Settings > Hostaway API (Account ID + API key, with a generic "Hostaway Public API" option). Distribution to many customers goes through the Marketplace: "Become a partner" form, Partnerships review (security, docs, support), build, Hostaway Partner Certification. **A listing is not guaranteed.** No fees published. ([docs](https://api.hostaway.com/documentation), [marketplace](https://hostaway.com/marketplace/))                                                                   | OAuth2 `client_credentials`. Token lifetime is **24 months in the text but about 184 days in the sample** (a conflict). Re-authenticate on 403.          | 200 per 10 s per account plus 200 per 10 s per IP. POST /reservations 200 per 10 s; priceDetails 400 per 10 s; sending messages 30/min.                                                  | Reservation created/updated and new message. Must be acknowledged within 20 s. Only **3 retries within about 1 h**; non-429 4xx responses are not retried.                                                                                                                                  | Any plan. Listings, reservations (`channelId`, e.g. 2002 = Vrbo), calendar and blocks, **owner statements, expenses and charges, financial reporting**, conversations, reviews (with replies on Airbnb, Booking.com and Vrbo). Changelog updated 2026-10-05. | **Requires approval** (the key works technically today). **Phase 3 first.** |
| **Guesty**     | An admin creates an OAuth app (Integrations > Developer tools). **But Guesty tells Marketplace and Channel partners not to use the Open API** and to contact partnerships@guesty.com instead. ([quick start](https://open-api-docs.guesty.com/docs/quick-start-guide))                                                                                                                                                                                                                                                                     | `client_credentials`. Tokens last 24 h, **max 5 tokens per key per 24 h**.                                                                               | Account-wide and shared: 15/s, 120/min, 5,000/h. More than 15 concurrent requests is an immediate breach, and repeated overages shrink the quota. Marketplace partner traffic is exempt. | Reservations (including v2), messages, payments, listings, calendar, tasks, guests. Svix-style signing. Retries up to about 10 h; endpoints disabled after 5 days of failures.                                                                                                              | Lite reportedly has no Open API (third-party source); Pro or above appears to be required. Accounting endpoints need the accounting add-on. MCP server in beta.                                                                                              | Requires approval                                                           |
| **Hospitable** | Personal Access Tokens cover **the host's own account only and must not be shared, even with trusted vendors**. Vendors must use OAuth through the Partner Portal (partners.hospitable.com) after their application is approved. "Connect API" vendors are unverified. ([PAT](https://help.hospitable.com/en/articles/8609392-accessing-the-public-api-with-a-personal-access-token-pat), [partner](https://help.hospitable.com/en/articles/16234154-how-can-i-become-an-integration-partner-with-hospitable-com-and-list-my-integration)) | PAT (1 year; read or write; can be IP-restricted) or OAuth                                                                                               | None published                                                                                                                                                                           | reservation.created/changed, property.*, message.created, review.created. Retries at 1 s, 5 s, 10 s, 1 h and 6 h. **No payload signature**: an IP allowlist only (38.80.170.0/24, stated ambiguously). Messages older than 12 h are not sent. Reviews only from Airbnb and direct bookings. | Essentials has no API. **Sources conflict** on whether Host or Professional is the minimum plan.                                                                                                                                                             | Requires approval                                                           |
| **OwnerRez**   | PATs are for private use only. OAuth apps come after contacting partnerhelp@ownerrez.com. **Apps that access other users' accounts need a partnership agreement**, with separate requests for Listing Endpoints Access and Messaging API Access. ([OAuth](https://www.ownerrez.com/support/articles/api-oauth-app))                                                                                                                                                                                                                        | OAuth 2.0 (Full or Read). Access tokens last 30 days with refresh; permanent tokens are being phased out.                                                | 300 per 5 min **per IP**                                                                                                                                                                 | OAuth only. Create/update/delete events for booking, property, guest, quote, inquiry and thread_message. Basic auth; 10 retries over about 4 h. Must answer within 4 s. All of an app's webhooks are paused if ≥50% of 100+ deliveries fail within about 1 h.                               | Bookings, Calendar, Properties, Owners, Guests, Payments, Refunds, Fees. Messages need an OAuth app. Listings and Reviews need a premium feature (HTTP 402 when gated).                                                                                      | Requires approval                                                           |
| **Uplisting**  | "Full REST API access" on all paid plans, with a legacy customer API key. **But v2 endpoints need a partner client ID** (`X-Uplisting-Client-Id`) even with a customer key, so contact partner@uplisting.io (corrected). ([docs](https://documenter.getpostman.com/view/6655410/2sBY4HSNpH))                                                                                                                                                                                                                                               | Basic auth (legacy key). OAuth Authorization Code + PKCE through `auth.airdna.co`. Access tokens last 1 h; refresh only with the `offline_access` scope. | 5/s and 100/min **per IP**; 15/min per property                                                                                                                                          | HMAC-signed. Bookings, properties, prices, restrictions, availability, messages, payments, reviews. Up to 21 retries over about 8.4 days; disabled after 5 consecutive terminal failures.                                                                                                   | Independent Host: £40/mo flat or 3%, ≤4 properties. MCP server.                                                                                                                                                                                              | Requires approval                                                           |
| **Smoobu**     | Developers must **contact Smoobu before starting**. Third-party providers serving more than one Smoobu user need separate authorisation; OAuth2 is for partners only. ([docs](https://docs.smoobu.com/))                                                                                                                                                                                                                                                                                                                                   | HMAC-signed requests with an API key. **The legacy `Api-Key` header sunsets on 31 Oct 2026** (an earlier changelog entry said 25 Sep).                   | 700/min (cut from 1,000 on 2026-09-17)                                                                                                                                                   | Rates, reservations, check-in, price elements, messages. No per-event subscription. Up to 10 URLs per connected user for partners.                                                                                                                                                          | Apartments, availability, reservations, rates and minimum stay, messages, guests, add-ons. Online Check-In is partner-only. HomeToGo-owned.                                                                                                                  | Requires approval                                                           |
| **Hostfully**  | Customers whose subscription includes API access ("Premium", an "Open API" add-on) get an agency key. **Hostfully warns not to build integrations on agency keys.** Partners must be listed in the Integration Zone (partnerships@hostfully.com); onboarding is by Google Form, which gives Basic Auth secrets and a sandbox; production is enabled on request. ([auth](https://dev.hostfully.com/reference/authentication.md))                                                                                                            | Agency key, or Basic Auth secrets + OAuth 2.0 authorization code                                                                                         | 10,000/h per client (a header mentions a 15-min window, which is inconsistent)                                                                                                           | Yes                                                                                                                                                                                                                                                                                         | Platform API v3 (v3.3, Q2 2026): properties, leads/bookings, calendar, pricing, messages, **owners, transactions**, reviews                                                                                                                                  | Requires approval                                                           |
| **Lodgify**    | **Unverified**: every page except `llms.txt` returned 403. ([llms.txt](https://docs.lodgify.com/llms.txt))                                                                                                                                                                                                                                                                                                                                                                                                                                 | Unknown                                                                                                                                                  | A "Rate Limits" guide exists                                                                                                                                                             | v1 subscribe/unsubscribe                                                                                                                                                                                                                                                                    | v1: properties, rates, availability, reservations, enquiries, quotes, messages. v2: properties, rates, availability calendar, bookings, quotes, message threads.                                                                                             | Treat as Requires approval until verified                                   |

**Multi-tenant cautions**

- Several limits apply per IP, not per key (OwnerRez, Uplisting, Hostaway). Guesty caps tokens per key per day. Beds24's credit budget is per account.
- Cache tokens, prefer webhooks, and **reconcile by polling**, because retry windows are short (Hostaway: 3 retries in about 1 h).
- Spread egress across IPs only if the vendor's terms allow it.

---

## 9. Replacement vs add-on: the strategic implication

|                                    | Connectivity layer (Channex, Rentals United white label, NextPax, Zodomus, Beds24 as backend)                                                                                                                    | PMS public API (Hostaway, Guesty, Hospitable, OwnerRez, Uplisting, Smoobu, Hostfully, Beds24 as PMS)                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What we become                     | The host's **only** channel manager or PMS for that property                                                                                                                                                     | A layer on top of the host's existing PMS                                                                                                                                |
| Coexists with the incumbent?       | **No.** Airbnb allows one PMS per account. Booking.com allows one provider per listing (vendor-reported). Vrbo allows one calendar owner. iCal is disabled on Booking.com and Vrbo once a provider is connected. | **Yes.** The host keeps their PMS and OTA connections.                                                                                                                   |
| Who it serves                      | Hosts with no PMS, or hosts willing to migrate                                                                                                                                                                   | Hosts already paying for that PMS (often on a plan with API access)                                                                                                      |
| What it adds                       | Prevention-grade availability push, reservations with guest details, and (with add-ons) messaging and reviews                                                                                                    | Reservations with channel and guest data, financials and owner statements (Hostaway, OwnerRez, Hostfully), and calendar blocks                                           |
| Cost                               | Fixed platform fee + per unit; certification; support load                                                                                                                                                       | Usually no fee to us; host plan requirements; partner approval per vendor                                                                                                |
| Main risks                         | Displacing the incumbent, vendor dependency, Airbnb terms likely flowing down (an inference), support for others' bookings                                                                                       | Each vendor's terms (Guesty, Hospitable and OwnerRez restrict customer-key use), unconfirmed rules on Airbnb data flowing to us (§2.2(E)), API changes made unilaterally |
| Fit with "neutral hub" positioning | Weak: it turns us into a PMS                                                                                                                                                                                     | **Strong**                                                                                                                                                               |

**Implication:** an add-on PMS connector fits Stayledger's positioning and does not compete with incumbents. Connected mode on a connectivity layer is a _different product_ (a replacement) and should be offered only as an explicit, opt-in choice per property.

---

## 10. Recommended phased strategy

### Phase 1: iCal + manual (Available now; implemented)

- **Scope:**
  - iCal import from the 11 sources in the brief plus any RFC 5545 URL;
  - an export feed per property per destination;
  - manual reservations and blocks;
  - conflict detection, feed health and alerts;
  - night-cap counting with an optional "limit reached" block.
- **Must happen before making launch claims:** the live-feed tests in §12.3, especially:
  - whether Booking.com accepts our URL and what its event text is;
  - Airbnb's block text and whether Airbnb honours block-type events;
  - Vrbo's export contents.
- **Proposed exit criteria for moving on:**
  - design partners run ≥2 healthy feeds per property for 4 weeks;
  - the false-positive conflict rate is acceptable;
  - real sample CSVs have been collected for Phase 2.

### Phase 2: CSV/XLS imports with column mapping (Available now; next milestone)

| File                                                         | Platform    | Format                | Join to stays by                                                     | Conf. of schema                                                          |
| ------------------------------------------------------------ | ----------- | --------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Earnings / transaction report                                | Airbnb      | CSV (configurable)    | Confirmation code (from the iCal Reservation URL; stored as an HMAC) | L (no published schema)                                                  |
| Payment history; Payout summary; Bank deposits               | Vrbo        | CSV/XLS; CSV          | Property + dates; Reservation ID within the CSVs                     | H for payment history and bank deposits; payout-summary columns unlisted |
| Reservation statements; Payout information; Reservation list | Booking.com | XLS/CSV; PDF/CSV; XLS | Room + dates; booking number within the files                        | L–M (headers unverified)                                                 |

**Importer requirements** (from the research):

- Map headers flexibly, with mappings saved and versioned per source.
- Detect a missing header row.
- Accept mixed date and number formats and different locales.
- Handle Airbnb's grouping of activity rows under a Payout row.
- Apply a column allow-list and show a preview before writing (data minimisation).
- Process uploads in memory or temp storage and delete the file within hours.
- Make re-uploads idempotent.

**Gate:** several real files per report type from design partners before we fix any parser.

### Phase 3: Connected mode (Requires approval). Two options, not mutually exclusive.

#### 3a. PMS add-on connectors, Hostaway first (recommended first)

**Why Hostaway:** it is the only PMS whose docs explicitly support a key generated by the customer, through a generic option. It also has:

- the richest money data (owner statements, expenses, financial reporting);
- reservations tagged with their channel;
- 200 requests per 10 s;
- webhooks;
- Airbnb Preferred+ and Vrbo Elite status.

**Gates:**

1. Written confirmation from Hostaway on use by a multi-tenant third party.
2. Legal review of Airbnb-sourced data flowing to us (Airbnb API Terms §2.2(E) permits sharing only under Partner Specific Terms).
3. Hostaway Marketplace application and certification, if we want distribution.

**Scope decision needed:** read-only by default, matching the non-goals. Optionally, write _blocks_ (not rates) through the PMS calendar, so that a "limit reached" block reaches every channel the PMS manages. That would be real enforcement instead of best-effort iCal.

**Next candidates and their gates:**

| PMS        | Gate                                      |
| ---------- | ----------------------------------------- |
| Uplisting  | Partner client ID                         |
| Beds24     | Marketplace (discretionary)               |
| OwnerRez   | Partnership agreement                     |
| Hospitable | Partner Portal OAuth                      |
| Smoobu     | Separate authorisation; HMAC from day one |
| Hostfully  | Integration Zone                          |
| Guesty     | partnerships@                             |

Design the OAuth flows from day one.

**Trade-offs:**

| Benefit                                                | Cost or constraint                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opens up S5 (hosts on a PMS) without displacing anyone | One partner approval per PMS, each discretionary with no published timeline                                                                           |
| Money data for Phase 2 statements without CSV friction | Legal ambiguity over Airbnb data flow-down; the host must be on a plan with API access                                                                |
| No OTA certification and no PCI                        | Short webhook retry windows; limits per IP in a multi-tenant SaaS; vendors change APIs unilaterally (e.g. Smoobu's key sunset, its 1,000→700/min cut) |

#### 3b. Channex white-label "Connected mode" (opt-in per property)

**Pursue only if** design partners show they would switch from their current setup to get prevention.

**Rules if we do:**

- **Opt-in per property, with an explicit warning that it replaces the host's current PMS or channel manager.**
- **Disable our iCal feeds for that property on Booking.com and Vrbo.** iCal and a connectivity provider cannot coexist there.
- **Exclude Vrbo** until Vrbo confirms in writing that Channex's username-and-password flow is authorised. Until then it violates our no-OTA-passwords rule.
- Assume Airbnb API Terms flow down. This is an inference, because Channex's agreement does not name Airbnb. Under that assumption: no marketing use, no market-wide statistics, **no analysis or optimisation of pricing or financial data (§2.2(A)(ii), no exception)**, and deletion within 30 days of termination. Get legal review.

**Trade-offs:**

| Benefit                                                                                                             | Cost or constraint                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Availability push and prevention-grade sync; reservations with guest details; messaging and reviews with the add-on | **$130/mo fixed**: about 14–19 properties' worth of subscription at the provisional €7–9 price, before the $0.50–1.00 per-unit fees and ignoring USD/EUR conversion |
| Booking.com, Expedia and Agoda without our own certification                                                        | Channex certification (queue, rate limiter, booking-revision acknowledgement, webhook endpoint, 500-day full sync); no published timeline                           |
| White-label UI and embedded mapping                                                                                 | Real live Airbnb listings needed for testing (no sandbox); listings must already exist (no creation until a 2027 target)                                            |
|                                                                                                                     | Makes us a replacement; exposes us to Channex's pricing, tier status and outages; Channex's agreement guarantees no channel                                         |

**Alternatives to Channex:**

| Layer             | Why not first                                             |
| ----------------- | --------------------------------------------------------- |
| Rentals United    | Commercial agreement; XML; owned by Guesty                |
| NextPax           | White-label price unconfirmed; $350 minimum               |
| Zodomus           | No Vrbo; partner status unverified                        |
| Beds24 as backend | No sandbox; sub-accounts can't be created through the API |

**Never pursue:** direct Airbnb, Booking.com, Vrbo or Expedia APIs (closed, discretionary and PCI-heavy). Revisit only if those programs open up and we have scale.

---

## 11. iCal engineering requirements

Derived from the research and consistent with the brief's technical decisions.

**Documented causes of double bookings** that these requirements address ([OwnerRez](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-common-issues-questions), [Hostfully](https://www.hostfully.com/blog/sync-airbnb-vrbo-calendars/), [RedAwning](https://www.redawning.com/pm/post/ical-vs-api-calendar-sync-vacation-rentals); M):

1. Refresh lag at both ends: up to 3 h at Airbnb, 4–6 h at many channels, plus 1–2 h of export caching.
2. One-way setups where the reverse link is missing.
3. Links that break silently after a URL is regenerated or a listing is reconnected.
4. Blocks that are not imported (Airbnb's "may or may not").
5. Bookings beyond the export horizon (Airbnb: about 365 days).
6. Pending or request-to-book bookings, and ghost blocks from abandoned checkouts.
7. Leftover iCal imports overwriting a channel manager's inventory (Agoda).
8. Circular or sideways syncing, including re-importing your own export.
9. Multi-unit listings: iCal models a single unit.
10. Manual blocks made on a channel calendar instead of the hub.
11. Restrictions (minimum stay, prep time) that feeds do not carry.

Off-by-one errors from time zones or inclusive-end misreading are a further parsing risk (our inference).

### 11.1 SSRF-safe fetcher

Sources: [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [AWS IMDS](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html); H.

**URL rules:**

- HTTPS only. Rewrite `webcal://` to `https://`.
- Port 443.
- No userinfo, no IP-literal hosts, and reject URLs that different parsers read differently.

**DNS and connection:**

- Resolve DNS and **reject any address that is not globally routable**. Check every A/AAAA record, including:
  - 127/8, 0/8, 10/8, 172.16/12, 192.168/16;
  - 100.64/10, 169.254/16, 192.0.0/24, 198.18/15, 224/4, 240/4;
  - ::1, fc00::/7 (which includes AWS IMDS v6 `fd00:ec2::254`), fe80::/10, ff00::/8;
  - **IPv4-mapped `::ffff:0:0/96`**, 64:ff9b::/96 and 2002::/16.

  OWASP does not cover IPv4-mapped addresses, so normalise them ourselves.

- **Pin the connection** to the validated IP, keeping the hostname for SNI, certificate checks and the Host header.

**Redirects, timeouts and size:**

- Follow redirects **manually, at most 3 hops**, re-validating each one.
- 5 s connect timeout, 20 s total.
- **Cap the body at 5 MB.** Parse it as a stream with a limit on the event count.

**Infrastructure:**

- Run fetch workers in an isolated subnet behind an egress proxy (e.g. [Smokescreen](https://github.com/stripe/smokescreen)).
- Require IMDSv2 with hop limit 1, or disable IMDS.
- Fetch workers hold no cloud credentials.

**Errors:** never show users raw response bodies or detailed connection errors, which would leak blind-SSRF signals. Map failures to generic, actionable categories.

**Optional fast path:** a confirmed allow-list of OTA feed hosts. Everything else takes the full path.

### 11.2 Polling etiquette

- Default interval: somewhere in the 5–20 min range suggested by the research. Pick one value (e.g. 10 min) and tune it from pilot data.
- Use conditional GET (`ETag` / `If-Modified-Since`). Whether OTAs honour it is **unknown**.
- Add jitter, exponential backoff on errors, and concurrency limits per host.
- Offer a manual "sync now" with a cooldown.
- No platform publishes limits for fetching its export, so keep request volume modest. Airbnb itself caps manual refreshes on its side.

### 11.3 Parser (RFC 5545)

Source: [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.txt); H.

- **Lines:** CRLF line endings, unfold folded lines (folds may split multi-byte UTF-8 characters), and tolerate LF-only feeds.
- **Dates:**
  - `VALUE=DATE` values are **property-local nights** with an **exclusive `DTEND`**, which equals the checkout day.
  - A DATE `DTSTART` with no `DTEND` or `DURATION` means one night. Accept `DURATION`, and reject events that have both `DTEND` and `DURATION`.
  - For `DATE-TIME` values with `Z` or `TZID`, convert to the property's time zone before deriving nights.
  - Treat floating times as being in the property's time zone. Off-by-one errors are a known risk.
- **Status:** honour `STATUS:CANCELLED` if a feed ever sends it (rare). Keep `SEQUENCE` and `LAST-MODIFIED` when present.
- **Snapshots:** store raw `.ics` snapshots (encrypted, with retention limits) for debugging. They also hold night history, which matters because Airbnb's feed shows only future dates.

### 11.4 Classification (booking vs block vs hold vs echo)

| Source      | Booking                                                                                             | Block or hold                              | Notes                                                                                                        | Conf. |
| ----------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ----- |
| Airbnb      | `SUMMARY:Reserved`                                                                                  | `Airbnb (Not available)` / `Not available` | Pending requests and ghost checkouts appear as blocks. Parse the confirmation code from the DESCRIPTION URL. | M / L |
| Booking.com | Cannot tell apart from blocks (unverified)                                                          | Reportedly `CLOSED - Not available`        | With a "booked only" feed, treat events as bookings; otherwise "unavailable".                                | L     |
| Vrbo        | `Reserved`                                                                                          | `Tentative` = hold                         | Names unreliable. Exclude holds from destination feeds by default.                                           | L     |
| Misterb&b   | —                                                                                                   | Echoed `BLOCKED`                           | Filter as an echo                                                                                            | L     |
| Any feed    | Configurable rules per feed (SUMMARY/DESCRIPTION patterns, "bookings only" filter, text exclusions) |                                            | Unknown text defaults to "unavailable"                                                                       | —     |

Conflict severity:

- **booking × booking** is critical;
- **booking × block** is a warning (it may be legitimate, an echo, or a hidden booking);
- **block × block** is ignored.

### 11.5 Identity and de-duplication

- Upsert idempotently on **(org, listing, UID)**, as the brief requires.
- Keep a fallback fingerprint of (feed, start, end, class), because UID stability across alterations is **unverified** for every OTA.
- Store the Airbnb confirmation code as an HMAC. That allows joins to CSV rows without keeping the raw code.

### 11.6 Cancellation semantics

- A missing event is **not proof** of cancellation. OwnerRez never cancels automatically. Beds24 treats a dropped event as cancelled. Some feeds drop past events.
- Mark the event "possibly cancelled". Mark it cancelled only when **all** of these hold:
  - it has been missing on **≥2 consecutive successful fetches**;
  - its dates lie **inside the feed's known horizon** (Airbnb: about 365 days);
  - it is **in the future**.
- Never cancel past events automatically, or events beyond the horizon.
- Airbnb bookings cut off at the horizon: keep the earlier end date until the real checkout appears.
- **Empty-feed guard:** a feed that suddenly drops to zero events, or loses most of them, raises a health alert and **does not** cancel anything.
- Vrbo cancellations may linger in its feed (L). Allow a manual override.

### 11.7 Conflict detection

- Re-evaluate after every change, comparing property-local nights across all sources, including manual stays.
- Alert immediately (email first; push and SMS later).
- Every alert states the source, the dates, and the platform's typical lag:

  | Platform    | Typical lag shown in the alert |
  | ----------- | ------------------------------ |
  | Airbnb      | about 3 h                      |
  | Booking.com | about 2 h (secondary)          |
  | Vrbo        | 30–120 min                     |

- Show channel-risk warnings when a booking arrives inside another channel's lag window.
- Recommend safeguards: Instant Book on one channel only, and buffer days.

### 11.8 Exporter

- **One feed per property per destination.** The URL is token-based, **ends in `.ics`** (Airbnb requires it), and the token can be revoked and rotated. If a channel rejects the URL, OwnerRez suggests trying `.ical` or `.cal` suffixes.
- **Valid RFC 5545 output:**
  - CRLF line endings and 75-octet folding;
  - `VALUE=DATE` for `DTSTART` and `DTEND`;
  - a stable `UID` such as `<stay-id>@<our-domain>`;
  - `DTSTAMP` constant per revision, with `SEQUENCE` and `LAST-MODIFIED` bumped on each change.
- **No guest PII** in the output. It carries availability only.
- **Options per destination:** "bookings only" or "bookings + blocks"; whether to include holds; and the "limit reached" block, which covers the remaining capped period once the cap minus a safety buffer for sync lag is reached.
- **Horizon** of 18–24 months. Airbnb imports up to 2 years.
- Respond fast, with `ETag` and `Last-Modified` headers.
- Log each pull (time, user agent, IP class) so we can show "last pulled by destination" (to validate).
- **Known destination limits:**

  | Destination          | Limit                               | Conf. |
  | -------------------- | ----------------------------------- | ----- |
  | Booking.com          | May reject our host                 | L     |
  | Furnished Finder     | Accepts only Airbnb or Vrbo domains | M     |
  | Holidu, Glamping Hub | Do not list generic sources         | —     |

  Test each destination in onboarding with a test block, as Holidu recommends.

### 11.9 Echo and loop prevention

- **Tag every event with its origin.** A destination's feed **never** includes events imported from that same destination.
- **Detect our own UIDs** when they come back in imported feeds, and drop them.
- **Known echo patterns:**
  - Vrbo warns that re-importing its own calendar causes payment issues.
  - Beds24 documents FeWo-direkt bounce-back.
  - Misterb&b echoes blocks as `BLOCKED`.
- **Airbnb is a special case:** it may re-export nights blocked by our feed under its own block text (undocumented). A block in an Airbnb feed whose dates exactly match an event we exported to Airbnb should be classed as a **suspected echo** and left out of conflict detection. This is our inference; confirm it in the live test.
- **Warn hosts** about circular or sideways syncing between channels. The hub should be the only cross-link.

### 11.10 Feed health and observability

- **States:** healthy / stale (no change, or last success older than N × interval) / failing (HTTP or DNS error) / suspicious (empty or sharp drop) / parse-error.
- **Per feed:** last successful fetch and its age, last error, event count over time, and run history.
- **Actionable messages:** for example, a 404 or 410 means "the link was probably regenerated; paste the new one".
- Alert on transitions, not on every failure.

### 11.11 Secret handling and data minimisation

Sources: [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) (H); compliance research.

- **iCal import URLs are bearer secrets.**
  - Encrypt them with **AES-256-GCM, using AAD = orgId**, plus an **HMAC fingerprint** for de-duplication.
  - Only the fetch worker can decrypt, and every decryption is audited.
  - **Never log them.** Queues and logs carry feed IDs only. Scrub URLs from error trackers and from HTTP-client exception messages, and turn off debug logging in the client.
  - The UI shows the host plus the last 4 characters only.
  - Purge a URL immediately on disconnect. Let hosts replace it.
- **Export tokens:** stored as a SHA-256 hash plus an encrypted copy for display (per the brief).
- **Minimise by default:** keep UID, dates, class and channel.
  - Drop Airbnb's last 4 phone digits unless the host opts in.
  - Store an HMAC of reservation codes.
- **Retention defaults** (compliance research; to be confirmed):
  - delete guest-identifying fields about 90 days after checkout (host-configurable);
  - keep de-identified night counts per property for the current and previous year, for caps;
  - delete everything within 30 days of contract end, offering an export first.
- **Breach caveat:** whether OTA export URLs can be regenerated is **unverified**, so a leak may not be fully fixable on our side.

---

## 12. Verification status

### 12.1 What the adversarial pass covered

| Research area                                             | Adversarial pass? | Score                  | Method limits                                                                                                           |
| --------------------------------------------------------- | ----------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Airbnb                                                    | Yes               | 16/22 claims confirmed | Direct fetches only (search budget exhausted). Community threads now redirect; MotoPress and Contra Costa returned 403. |
| Booking.com                                               | Yes               | 15/20                  | Partner Help returned 403 or a bot challenge (not bypassed). connectivity.booking.com had a TLS error.                  |
| Vrbo / Expedia                                            | Yes               | 19/24                  | Hostaway support, Smoobu, vrbo.com/connectivity returned 403/429; Vrbo fee pages returned errors.                       |
| Connectivity layers and PMS APIs                          | Yes               | 24/28                  | Lodgify docs (403); Hospitable and Expedia portals are rendered by JS.                                                  |
| Long-tail platforms, competitors, pain points, compliance | **No**            | —                      | Single pass; search budget exhausted part-way                                                                           |

### 12.2 Confirmed vs refuted or corrected

**Confirmed by the adversarial pass:**

- **Airbnb:**
  - There is no self-serve API and no apply path.
  - API Terms details: NDA, security review, 6-month mandatory features, MFA, OWASP, quarterly scans, 7/30/90/180-day patching, 1 h/24 h incident notice, termination at will, 30-day deletion, USD 1,000 cap.
  - Help article 99: 3 h refresh, rate-limited refresh, 2-year import, `.ics`.
  - The earnings CSV path (help 3632).
  - Terms of Service §11.1 and §16.
  - Channex: $130 + $0.50, 14-test certification with screen-share, 2 h OAuth link, one connection per Airbnb account, messaging and reviews endpoints.
- **Booking.com:**
  - The connectivity pause notice and "no direct property connections".
  - API list, endpoints, TLS 1.2.
  - Certification, self-assessment, PCI and beta.
  - Token auth: 1 h JWT, 30 per hour, Basic sunset 31 Dec 2025, JWKS 11 Nov 2025.
  - Messaging v1.2, Guest Review internal-only, Promotions percentage-only, add-ons removed, 20 s spacing, OTA_HotelProductNotif sunset.
- **Vrbo / Expedia:**
  - Expedia's lodging hub eligibility and onboarding steps.
  - CPP 2026/27 requirements and deadlines.
  - The License Agreement.
  - Vrbo iCal import limits.
  - Fields in Payment history, Payout summary and Bank deposits.
  - Vendor tier claims for 2026.
- **Connectivity:**
  - Channex pricing, certification, Airbnb OAuth and one-PMS rule, no Airbnb sandbox, 2027 listing-creation target, opt-in flows for Booking.com, Expedia and Agoda, the Vrbo credential flow, rate limits and webhooks.
  - Facts for Guesty, Hospitable, OwnerRez, Smoobu, Hostfully and Beds24.

**Refuted or corrected (already reflected in this document):**

| Claim as researched                                               | Correction                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Booking.com Content API sunsets 31 Dec 2026                       | Only the deprecated "Legacy Content API" (HDCN) endpoints and the House Rules endpoints sunset                                                  |
| All Booking.com calls are HTTPS POST                              | JSON/RESTful APIs exist too; the rate-limit table lists PUT                                                                                     |
| PII is required for 5 Booking.com APIs                            | Also required for Guest Review, Opportunities and Property Details                                                                              |
| Booking.com Demand API "remains open"                             | It requires a Managed Affiliate Partner contract                                                                                                |
| Booking.com "gaps up to ~3 h"                                     | Misattributed: that figure is Airbnb's 3 h refresh                                                                                              |
| Booking.com one-provider-per-listing is official                  | Official docs say nothing; it is vendor-sourced. The menu label is "Account > Channel Manager" in the FAQ                                       |
| Airbnb §2.2 exceptions cover only E/F/I                           | Also J (messages) and X (payments). (A)(ii) and (V)(iii) have no exception                                                                      |
| Rentals United onboarding starts with sales                       | A sandbox is self-serve; production needs certification plus an agreement. Host pricing is public ($330 Pro)                                    |
| Hostaway tokens last 24 months                                    | The docs' own sample shows about 184 days; the 12-month renewal advice is unverified                                                            |
| Channex passes Airbnb's terms on to customers                     | Its Customer Agreement never names Airbnb; flow-down is our inference                                                                           |
| Airbnb iCal URL rotation is undocumented                          | The only source for the URL format says links can be regenerated. Both points are unverified                                                    |
| Vrbo has Elite, Preferred and Integrated tiers                    | "Integrated" comes from Expedia's lodging guide. Vrbo and Expedia lodging look like separate programs                                           |
| Vrbo iCal export works for all live listings                      | Expedia's 2023 one-pager says software-connected properties cannot sync calendars, so export is probably unavailable too                        |
| Vrbo iCal includes guest names                                    | The evidence was misdescribed. OwnerRez's Channel Bridge note implies dates only                                                                |
| Expedia can suspend the License Agreement immediately             | Termination needs 30 days' notice; immediate suspension applies to Program participation only; the API key can be revoked at any time           |
| Vrbo "20 min" refresh                                             | It is the delay before a new import first appears, not a refresh interval                                                                       |
| Uplisting is self-serve with a customer key                       | v2 endpoints need a partner client ID                                                                                                           |
| NextPax holds Booking.com Premier and lists reviews; $350 minimum | It claims **Premier Plus**; reviews are not listed; the white-label price is unconfirmed                                                        |
| Beds24 white label costs €19/mo                                   | That is a booking-page subdomain; API white-label pricing is unpublished                                                                        |
| Channex does not offer Vrbo (absent from its pricing page)        | The integrations directory lists Vrbo on the WhiteLabel plan. It works through host credentials, and official Vrbo authorisation is unconfirmed |

### 12.3 Still unverified: needs live-feed tests (week 1, on design partners' real listings)

| #   | Test                                                                                | Platform                                                    | Record                                                                                                                                                                        | Decides                                                               |
| --- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| T1  | Export a feed with a booking, a host block, a pending request and a prep-time block | Airbnb                                                      | SUMMARY/DESCRIPTION strings (is `Airbnb (Not available)` still used?), UID format, PRODID, horizon (365 vs 364), whether past events appear, phone last 4 after anonymisation | Classification rules; whether to minimise the phone digits            |
| T2  | Alter a booking's dates; cancel and rebook                                          | Airbnb, Vrbo, Booking.com                                   | UID stability; whether `STATUS`/`SEQUENCE` are used; how long until the event disappears                                                                                      | Identity and cancellation rules                                       |
| T3  | Import our `.ics` feed carrying a booking-type event and a block-type event         | Airbnb                                                      | Whether each blocks Airbnb nights ("may or may not"); actual pull interval; whether Airbnb re-exports them                                                                    | Whether "limit reached" works on Airbnb; echo heuristics              |
| T4  | Regenerate the export link                                                          | Airbnb, Booking.com, Vrbo                                   | Whether rotation exists and whether the old URL dies                                                                                                                          | Breach playbook; "link regenerated" health message                    |
| T5  | Export "booked only" vs "booked + closed"                                           | Booking.com                                                 | Whether the option exists; event text (is `CLOSED - Not available` still used?); whether bookings and closures can be told apart                                              | Classification                                                        |
| T6  | Import our hub URL                                                                  | Booking.com                                                 | Accepted or "invalid" (single-source claim of rejection since ~Mar 2025)                                                                                                      | Whether hub export and "limit reached" can be promised on Booking.com |
| T7  | Export with and without tentative holds                                             | Vrbo                                                        | SUMMARY values, guest-name presence, UID format, caching (~2 h?)                                                                                                              | Classification and privacy handling                                   |
| T8  | Try to import or export on a PMS-connected listing                                  | Vrbo, Booking.com, Agoda                                    | Whether iCal is hidden or blocked                                                                                                                                             | Onboarding eligibility messages                                       |
| T9  | Import our feed                                                                     | Holidu, Glamping Hub, Hipcamp, Plum Guide, Interhome, Agoda | Accepted? Refresh interval observed                                                                                                                                           | Which destinations we list as supported                               |
| T10 | Obtain an EPC export link                                                           | Expedia                                                     | Self-serve or via account manager? Is it valid iCal?                                                                                                                          | Whether EPC stays in the list                                         |
| T11 | Conditional GET                                                                     | All                                                         | `ETag` / `Last-Modified` / 304 behaviour                                                                                                                                      | Polling cost                                                          |
| T12 | Observe pulls of our export                                                         | All destinations                                            | User agent and IP patterns; intervals                                                                                                                                         | "Last pulled by destination" feature; real lag figures                |

### 12.4 Still unverified: needs a vendor, legal or desk check

- Whether Airbnb is accepting any new API partners in 2026. No official statement exists.
- Whether Airbnb's host-only-fee requirement applies to hosts using only iCal tools, and when the split fee ends.
- Booking.com's official iCal refresh interval and the date the pause started. Whether payout statements can be auto-emailed to a third-party address in every market. The current headers of the reservation list and statements.
- Vrbo's official refresh interval; the Payout summary columns; whether a reservations export exists.
- Whether Channex has any Airbnb-side requirements for resellers, and what the Airbnb consent screen shows (Channex or our brand). Channex's realistic certification time.
- Whether Hostaway, Guesty or Hospitable terms allow a multi-tenant SaaS to use keys generated by the customer. Whether Airbnb data obtained through a PMS may flow to us.
- Pricing and terms for Rentals United and NextPax white label. Zodomus's Airbnb partner status. The scope of Hospitable's "Connect API". The price of Hostfully's "Open API" add-on. Every term of Lodgify's API.
- Long-tail iCal facts that rest on a single pass: Hipcamp two-way vs export-only, Misterb&b support, Interhome's 60-minute lag, Trip.com iCal, and the Marriott minimum portfolio.

---

## 13. Sources

**Airbnb**

- Help: [99 (iCal)](https://www.airbnb.com/help/article/99) · [990 (cancellation fees)](https://www.airbnb.com/help/article/990) · [1857 (fees)](https://www.airbnb.com/help/article/1857) · [2958](https://www.airbnb.com/help/article/2958) · [2347](https://www.airbnb.com/help/article/2347) · [1864](https://www.airbnb.com/help/article/1864) · [3632 (earnings report)](https://www.airbnb.com/help/article/3632) · [418](https://www.airbnb.com/help/article/418) · [2513 (teams)](https://www.airbnb.com/help/article/2513) · [2862 (Host Privacy Standards)](https://www.airbnb.com/help/article/2862)
- Terms: [API Terms](https://www.airbnb.com/terms/api) · [Terms of Service](https://www.airbnb.com/terms)
- Partners: [Developer portal](https://developer.withairbnb.com/) · [Software Partners](https://www.airbnb.com/software-partners) · [All partners](https://www.airbnb.com/software-partners/all-partners) · [2025 Preferred list](https://news.airbnb.com/announcing-our-2025-preferred-software-partners/) · [Hospitable on partnerships](https://hospitable.com/airbnb-partnerships) · [Hostaway Preferred+ 2026](https://www.hostaway.com/blog/airbnb-preferred-plus-2026/)
- iCal and CSV evidence: [Uplisting on the 2019 iCal change](https://www.uplisting.io/blog/how-the-airbnb-icalendar-ical-changes-will-affect-you-and-how-to-avoid-disruption) · [Beds24 Airbnb iCal](https://wiki.beds24.com/index.php/Airbnb_iCal) · [OwnerRez Airbnb iCal](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-airbnb) · [iCal teardown 2026](https://www.duskolicanin.com/blog/how-airbnb-ical-sync-works-teardown-2026) · [Apify (URL format only)](https://apify.com/khadinakbar/airbnb-calendar-availability-scraper) · [Tehama TOT guide](https://tehama.gov/wp-content/uploads/2024/08/TOT-AirBnB-Instructions-24.08.21.pdf) · [VRPlatform deposit imports](https://docs.vrplatform.app/guides/integrate/airbnb-deposit-imports) · [AirHostsForum on phone anonymisation](https://airhostsforum.com/t/airbnb-anonymizing-host-and-guest-phone-numbers/63664)

**Booking.com**

- Connectivity: [connect.booking.com](https://connect.booking.com/) · [Connectivity docs](https://developers.booking.com/connectivity/docs) · [Index/content](https://developers.booking.com/connectivity/docs/index-content) · [Going live](https://developers.booking.com/connectivity/docs/going_live) · [Token auth](https://developers.booking.com/connectivity/docs/token-based-authentication) · [Connections API](https://developers.booking.com/connectivity/docs/connections-api/connections-overview) · [Managing connections](https://developers.booking.com/connectivity/docs/connections-api/managing-connections-api/) · [Changelog](https://developers.booking.com/connectivity/docs/changelog/changelog-archive) · [Roadmap](https://developers.booking.com/connectivity/roadmap) · [Review API](https://developers.booking.com/connectivity/docs/review-api) · [Promotions](https://developers.booking.com/connectivity/docs/promotions)
- Partner Help (snippets): [Sync calendars](https://partner.booking.com/en-us/help/rates-availability/extranet-calendar/syncing-your-bookingcom-calendar-third-party-calendars) · [Connectivity provider](https://partner.booking.com/en-us/help/channel-manager/setup/setting-and-working-connectivity-provider) · [Reservations](https://partner.booking.com/en-us/help/first-steps/first-reservations/reviewing-information-about-reservations-made-your-property) · [Reservation statement](https://partner.booking.com/en-us/help/commission-invoices-tax/invoices/reviewing-your-reservation-statement) · [US/CA PM payouts](https://partner.booking.com/en-gb/help/policies-payments/payment-products/payments-faqs-property-management-companies-us-and-canada) · [Payments FAQ](https://partner.booking.com/en-us/help/policies-payments/payment-products/payments-bookingcom-faqs)
- Secondary: [FutureStay](https://www.futurestay.com/read/how-to-sync-airbnb-and-booking-com-calendars) · [wpbookingcalendar FAQ](https://wpbookingcalendar.com/faq/sync-issue-with-booking-com/) · [MotoPress forum](https://motopress.com/forums/topic/channel-manager/page/4/) · [Hospitable: disconnect provider](https://help.hospitable.com/en/articles/16984524-disconnect-another-provider-before-connecting-hospitable) · [Hospitable: Booking.com tiers](https://hospitable.com/booking-com-connectivity-partners) · [Rentals United: Booking.com API](https://rentalsunited.com/blog/how-the-api-for-booking-com-works/) · [Supergood (not independent)](https://supergood.ai/api-report-card/booking-com) · [Booking.com privacy](https://www.booking.com/content/privacy.html)

**Vrbo / Expedia**

- Vrbo help: [Import](https://help.vrbo.com/articles/How-do-I-import-my-iCal-or-Google-calendar) · [Export](https://help.vrbo.com/articles/Export-your-reservation-calendar) · [Payment details](https://help.vrbo.com/articles/How-do-I-export-my-payment-details) · [Payout summary](https://help.vrbo.com/articles/How-do-I-view-my-payout-summary) · [Bank deposits](https://help.vrbo.com/articles/What-is-the-Bank-deposit-report) · [Connecting software](https://help.vrbo.com/articles/Connecting-your-software-to-HomeAway) · [iCal one-pager (2023)](https://host.expediagroup.com/content/dam/unified/partner/documents/one-pagers/iCal_onepager_en-us.pdf)
- Programs: [Vrbo connectivity](https://partner.expediagroup.com/en-us/industries/vacation-rentals/vrbo-connectivity-solutions) · [Expedia VR](https://partner.expediagroup.com/en-us/industries/vacation-rentals) · [EPC connectivity guide](https://www.expediapartnercentral.com/connectivity) · [Expedia lodging](https://developers.expediagroup.com/supply/lodging) · [CPP](https://developers.expediagroup.com/supply/lodging/cpp/overview) · [License](https://developers.expediagroup.com/supply/lodging/license) · [Updates](https://developers.expediagroup.com/supply/lodging/updates) · [EPC sign-up](https://apps.expediapartnercentral.com/en_US/list)
- Secondary: [OwnerRez Vrbo iCal](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-vrbo) · [OwnerRez Vrbo API vs non-API](https://www.ownerrez.com/support/articles/channel-management-vrbo-api-vs-vrbo-non-api) · [Lodgix](https://support.lodgix.com/en/articles/3323731-calendar-sync-for-vrbo) · [Hospitable Vrbo limitations](https://help.hospitable.com/en/articles/8890452-vrbo-s-limitations-when-connected-to-another-property-management-software) · [Hospitable community](https://community.hospitable.com/onboarding-corner-49/vrbo-account-connection-issue-with-hospitable-anyone-else-experiencing-this-2225) · [Tehama Vrbo guide](https://tehama.gov/wp-content/uploads/2024/08/TOT-VRBO-Instructions-24.08.21.pdf) · [Chekin EPC iCal](https://support.chekin.com/en/finding-your-ical-link-chekin-help-center) · [Fursat EPC iCal](https://getfursat.com/guides/where-to-find-expedia-ical-export-link) · [Uplisting Expedia](https://support.uplisting.io/en/article/expedia-1ghudfv/) · [NextPax Vrbo 2026](https://nextpax.com/resources/nextpax-officially-announced-as-preferred-partner-of-vrbo-for-2026) · [Hostaway Vrbo Elite](https://www.hostaway.com/blog/vrbo-elite-partner/) · [OwnerRez Vrbo Elite](https://www.ownerrez.com/blog/ownerrez-wins-vrbo-elite-status-6th-year-in-a-row)

**Long-tail platforms**

- Agoda: [Partner Hub calendar](https://partnerhub.agoda.com/tr-tr/?p=103279) · [Agoda supply docs](https://developer.agoda.com/supply/docs) · [Become a partner](https://developer.agoda.com/supply/docs/how-to-become-a-partner.md) · [AirHost on Agoda](https://support.airhost.co/en/articles/9000653-channel-agoda-channel-creation-synchronization-specifications)
- Google Vacation Rentals: [eligibility](https://support.google.com/hotelprices/answer/12564561) · [partner requirements](https://support.google.com/hotelprices/answer/12567939) · [partner list](https://support.google.com/hotelprices/answer/10224602?hl=en) · [onboarding](https://developers.google.com/hotels/vacation-rentals/dev-guide/onboarding)
- Holidu and Hipcamp: [Holidu iCal](https://www.holidu.co.uk/help/host/managing-your-listings/how-do-i-configure-an-icalsync-to-connect-my-calendar-with-other-platforms) · [Hipcamp iCal](https://support.hipcamp.com/hc/en-gb/articles/360038626112) · [Hipcamp integrations](https://support.hipcamp.com/hc/en-us/articles/19016296707220-Does-Hipcamp-integrate-with-my-reservation-system-or-property-management-system) · [Supergood Hipcamp](https://supergood.ai/api-report-card/hipcamp)
- Plum Guide, Glamping Hub, atraveo: [Plum Guide import](https://help.plumguide.com/en/articles/4684255-calendar-sync-how-to-import-calendars-from-other-platforms-using-ical-links) · [Plum Guide export](https://help.plumguide.com/en/articles/4839088-calendar-sync-how-to-export-your-plum-guide-calendar-link-to-other-platforms) · [Glamping Hub](https://glampinghub.com/listing-on-glampinghub) · [MyAllocator Glamping Hub](https://myallocator.cloudbeds.com/hc/en-us/articles/360023523994-connecting-glamping-hub-to-myallocator) · [atraveo iCal](https://guide.atraveo.com/en/article/ical)
- Furnished Finder, Tripadvisor: [Furnished Finder](https://support.furnishedfinder.com/hc/en-us/articles/35107733754779-How-Do-I-Link-Another-Calendar) · [Hospitable Furnished Finder](https://help.hospitable.com/en/articles/10529437-sync-calendars-with-furnished-finder) · [Tripadvisor shutdown](https://www.rentalscaleup.com/tripadvisor-shuts-down-vacation-rental-bookings/) · [VRMA on Tripadvisor](https://arrival.vrma.org/Blog/tripadvisor-shutters-vacation-rental-direct-bookings-in-favor-of-third-party-providers)
- HomeToGo, Marriott, Trip.com, Misterb&b: [OwnerRez HomeToGo](https://www.ownerrez.com/support/articles/channel-management-api-integrations-hometogo-setup-connecting) · [Rentals United HomeToGo](https://rentalsunited.com/hometogo/) · [Rentals United Marriott](https://rentalsunited.com/blog/homes-villas-by-marriott-how-to-get-your-properties-listed/) · [Rentals United Trip.com](https://rentalsunited.com/?p=45774) · [NextPax Trip.com](https://nextpax.com/resources/nextpax-travel-technology-announces-distribution-partnership-with-trip-com-group) · [Hostaway Misterb&b](https://support.hostaway.com/hc/en-us/articles/4406512103579-How-to-connect-to-MisterBnB)

**Connectivity layers**

- Channex: [Pricing](https://channex.io/pricing) · [Docs](https://docs.channex.io/) · [Certification tests](https://docs.channex.io/api-v.1-documentation/pms-certification-tests.md) · [Airbnb API](https://docs.channex.io/api-v.1-documentation/airbnb-api.md) · [Airbnb mapping](https://docs.channex.io/channel-mapping-guides/airbnb.md) · [Airbnb test accounts](https://docs.channex.io/guides/test-accounts-for-airbnb.md) · [Booking.com mapping](https://docs.channex.io/channel-mapping-guides/booking.com.md) · [Expedia mapping](https://docs.channex.io/channel-mapping-guides/expedia.md) · [Agoda mapping](https://docs.channex.io/channel-mapping-guides/agoda.md) · [Vrbo mapping](https://docs.channex.io/channel-mapping-guides/vrbo.md) · [Vrbo integration](https://channex.io/integrations/vrbo) · [Rate limits](https://docs.channex.io/api-v.1-documentation/rate-limits.md) · [Webhooks](https://docs.channex.io/api-v.1-documentation/webhook-collection.md) · [Messages](https://docs.channex.io/api-v.1-documentation/messages-collection.md) · [Channel IFrame](https://docs.channex.io/api-v.1-documentation/channel-iframe.md) · [Connect first property](https://channex.io/connect-first-property) · [Customer Agreement](https://channex.io/policy)
- Rentals United: [Developer portal](https://developer.rentalsunited.com/) · [White label](https://rentalsunited.com/white-label-channel-manager/) · [Pricing](https://rentalsunited.com/pricing/)
- Others: [NextPax pricing](https://nextpax.com/nextpax-pricing) · [NextPax connectivity API](https://nextpax.com/pms-connectivity-api) · [Beds24 API v2](https://wiki.beds24.com/index.php/API_V2.0) · [Beds24 Marketplace](https://wiki.beds24.com/index.php/Organizations_and_the_Marketplace) · [Beds24 PMS guide](https://wiki.beds24.com/index.php/PMSs:_How_to_connect_to_Beds24_and_use_Airbnb_via_API_V2) · [Beds24 pricing](https://beds24.com/pricing.html) · [Zodomus](https://zodomus.com/) · [Zodomus pricing](https://zodomus.com/pricing) · [BookingPal](https://bookingpal.com/) · [Smily developers](https://developers.bookingsync.com/)

**PMS APIs**

- Hostaway and Guesty: [Hostaway API](https://api.hostaway.com/documentation) · [Hostaway Marketplace](https://hostaway.com/marketplace/) · [Hostaway key article](https://support.hostaway.com/hc/en-us/articles/360002576293-Hostaway-Public-API-Account-Secret-Key) · [Guesty quick start](https://open-api-docs.guesty.com/docs/quick-start-guide) · [Guesty rate limits](https://open-api-docs.guesty.com/docs/rate-limits) · [Guesty webhooks](https://open-api-docs.guesty.com/docs/webhooks) · [CraftedStays on Guesty plans](https://help.craftedstays.co/en/articles/13548962)
- Hospitable: [PAT](https://help.hospitable.com/en/articles/8609392-accessing-the-public-api-with-a-personal-access-token-pat) · [Webhooks](https://help.hospitable.com/en/articles/10008203-webhooks-for-reservations-properties-messages-and-reviews) · [Integrations](https://help.hospitable.com/en/articles/13835861-getting-started-with-integrations) · [Partner](https://help.hospitable.com/en/articles/16234154-how-can-i-become-an-integration-partner-with-hospitable-com-and-list-my-integration) · [Vendor OAuth](https://help.hospitable.com/en/articles/16234141-how-can-vendors-manage-oauth-credentials-redirect-urls-and-webhooks-for-hospitable-integrations)
- OwnerRez: [OAuth apps](https://www.ownerrez.com/support/articles/api-oauth-app) · [Rate limiting](https://www.ownerrez.com/support/articles/api-rate-limiting) · [Webhooks](https://www.ownerrez.com/support/articles/api-webhooks) · [API v2](https://api.ownerrez.com/help/v2)
- Others: [Uplisting API](https://documenter.getpostman.com/view/6655410/2sBY4HSNpH) · [Uplisting pricing](https://www.uplisting.io/pricing) · [Smoobu API](https://docs.smoobu.com/) · [Hostfully auth](https://dev.hostfully.com/reference/authentication.md) · [Hostfully getting started](https://dev.hostfully.com/reference/getting-started.md) · [Lodgify llms.txt](https://docs.lodgify.com/llms.txt)

**iCal mechanics, security and compliance**

- iCal: [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.txt) · [OwnerRez common iCal issues](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-common-issues-questions) · [Hostfully iCal](https://www.hostfully.com/blog/sync-airbnb-vrbo-calendars/) · [RedAwning iCal vs API](https://www.redawning.com/pm/post/ical-vs-api-calendar-sync-vacation-rentals) · [Hospitable iCal](https://hospitable.com/features/ical-integrations) · [iGMS iCal](https://help.igms.com/en/articles/9927697-importing-calendars-to-igms-via-ical) · [RentTools](https://renttools.io/blog/airbnb-calendar-not-syncing)
- Security: [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) · [AWS IMDS](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html) · [Smokescreen](https://github.com/stripe/smokescreen)
- Data protection and regulation: [GDPR Art. 28](https://gdpr-info.eu/art-28-gdpr/) · [GDPR Art. 30](https://gdpr-info.eu/art-30-gdpr/) · [GDPR Art. 27](https://gdpr-info.eu/art-27-gdpr/) · [Reg. (EU) 2024/1028](https://eur-lex.europa.eu/eli/reg/2024/1028/oj/eng)
