# Stayledger: product discovery

**As of:** 2026-10-18 · **Status:** draft for design-partner validation · **Companion:** [Integration feasibility](./integration-feasibility.md)

"Stayledger" is a working name only; the trademark has not been checked. Product direction and strategy follow the decisions brief of 2026-10-18. This document sets out the evidence behind that direction and shows where the evidence is thin.

**Confidence tags** on material claims:

- **H**: we read the primary source directly, or the adversarial verification pass confirmed the claim.
- **M**: we saw the primary source only through a search snippet, or several secondary sources agree.
- **L**: a single vendor or secondary source, a stale source (mostly before 2025), or sources that conflict.

**Research limits.** Every research stream ran out of web-search budget before it finished. We could not read Reddit, G2, Capterra, Booking.com Partner Help (HTTP 403), parts of the Vrbo help centre (error pages), or Lodgify's docs and pricing (403). An adversarial fact-check covered the Airbnb, Booking.com, Vrbo and connectivity notes. The competitor, pain-point, other-platform and compliance notes were not fact-checked. Frequency figures below show direction, not statistical precision.

---

## 1. Executive summary

**Recommendation:** build Stayledger as a neutral "single ledger of every stay", a calendar, sync-health and compliance hub for independent hosts and small property managers (1–30 units) who list the same homes on two or more platforms without a channel manager. Do not build a channel manager or PMS: API-grade sync is now free ([Hospitable Essentials](https://community.hospitable.com/hospitable-changelog-3/introducing-essentials-1422), $0 since 1 Apr 2026), every serious incumbent holds invite-only Airbnb Preferred/Preferred+ API status, Booking.com has [paused onboarding of new connectivity providers](https://connect.booking.com/), and Vrbo/Expedia connectivity is discretionary and PCI-heavy. We integrate only through methods every host already controls (iCal feeds, manual entries and, next, host-downloaded CSV exports), and we say plainly that we detect and alert on double bookings and broken feeds but never prevent them, because Airbnb pulls imported calendars only [every 3 hours](https://www.airbnb.com/help/article/99). The best-evidenced pain is double bookings from iCal lag and silently broken feeds, which cost the host a [10–50% Airbnb cancellation fee (minimum $50)](https://www.airbnb.com/help/article/990), the payout and possibly Superhost status. The wedge is night-cap and registration compliance counted across platforms in regulated cities (London 90 nights, Paris 90, Amsterdam 30 or 15, EU Regulation 2024/1028 applied since 20 May 2026), because each platform enforces caps only on its own bookings while the legal cap applies per property across every channel. The MVP is an iCal import/export hub with manual stays, conflict detection across sources, a sync log and alerts for each feed, a unified timeline, and cross-channel night counters that can publish a "limit reached" block to every platform; CSV import with column mapping follows, then opt-in PMS add-on connectors (Hostaway first) and/or a Channex-based "Connected mode". Pricing (Free, about €6 or about €10 per property per month) is a placeholder to test with design partners. The main risks are low willingness to pay among 1–3-unit hosts, iCal eligibility rules that exclude channel-manager users and multi-unit room types, and feed details (such as Booking.com's event text and whether it accepts our feed URL) that only live-feed tests can settle.

---

## 2. Market snapshot

### 2.1 Consolidation (2024–2026)

| Group                            | Moves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Conf. |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| **Guesty**                       | Bought Rentals United (announced 2 May 2024; runs as a standalone business) and completed the purchase of Smily (formerly BookingSync) on 17 Sep 2026. Earlier it bought Kigo, MyVR, Your Porter, YieldPlanet, HiRUM and StaySense. It claims 500k+ properties and $410M raised. It shut down Guesty for Hosts on 31 May 2026 and moved those users to Lite or Pro. [Smily PR](https://www.guesty.com/press/guesty-acquires-smily-deepening-its-investment-in-frances-booming-short-term-rental-market/), [Skift](https://skift.com/2024/05/02/guesty-vacation-rental-software-provider-acquires-rentals-united/), [GfH FAQ](https://help.guestyforhosts.com/hc/en-gb/articles/15967845865885-Guesty-Lite-FAQs-for-Guesty-For-Hosts-users) | H     |
| **Hostaway**                     | Raised $365M at a $925M post-money valuation (Dec 2024). A press release of 23 Oct 2025 claims a valuation of about $1B. Its Marketplace lists 200+ integrations. [PR](https://www.tendancehotellerie.fr/articles-breves/communique-de-presse/25118-article/hostaway-annonce-avoir-atteint-le-statut-de-licorne), [Marketplace](https://hostaway.com/marketplace/)                                                                                                                                                                                                                                                                                                                                                                         | M     |
| **HomeToGo**                     | Has owned Smoobu since 2021, in its HomeToGo_PRO segment. Its purchase of Interhome closed in Aug 2025. It therefore owns both channels and a PMS. [Wikipedia](https://en.wikipedia.org/wiki/HomeToGo)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | H     |
| **Inhabit / Blue Star / Casago** | Inhabit rolled up Streamline, LiveRez, VRM, SuperControl and LMPM. Blue Star holds a majority of Track (since Jul 2022) and invested in Hostfully (Sep 2025, second-hand). Casago took Vacasa private for about $130M (around 1 May 2025). [Rapid Eye](https://rapideyeinspections.com/blog/who-owns-vacation-rental-software/), [Wikipedia](https://en.wikipedia.org/wiki/Vacasa)                                                                                                                                                                                                                                                                                                                                                         | M     |
| **Expedia**                      | Owns Escapia; Escapia's own page names no owner, so this rests on a second-hand source ([Cavmir](https://cavmir.com/resources/pms-platforms/), [Escapia](https://www.escapia.com/)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | L     |
| **New AI-first entrants**        | SuperHote (France) claims 100k+ hosts and is Airbnb Preferred+. Guesty, Track and Hospitable now offer MCP or AI-assistant access.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | M     |

**Implication:** a few large incumbents keep absorbing neighbouring features: pricing, AI messaging, owner statements and MCP. The independent connectivity infrastructure many vendors relied on (Rentals United, Smily) is now owned by a competitor.

### 2.2 The price floor for sync is $0

| Product                  | Entry price                                                          | Notes                                                                                                                                                                                                                                                                               | Conf. |
| ------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Hospitable Essentials    | **$0**, unlimited properties                                         | API-based sync for Airbnb, Vrbo and Booking.com (the pricing page also lists Agoda), a unified inbox and turnover tasks. No owner tools, integrations, API or direct-booking site. [Changelog](https://community.hospitable.com/hospitable-changelog-3/introducing-essentials-1422) | H     |
| Zeevou                   | "Forever Free"                                                       | Unlimited properties and iCal sync, paid for by fees on its own booking network. (competitor research; no separate source URL)                                                                                                                                                      | M     |
| Guesty Lite              | from $9/listing/mo                                                   | Covers 1–3 listings and syncs Airbnb, Booking.com and Vrbo. [Pricing](https://www.guesty.com/pricing/)                                                                                                                                                                              | H     |
| Turno                    | Free for 1 property                                                  | About $8–10 per property otherwise (third-party figure; Turno's own page returned 403). [bnbcalc](https://www.bnbcalc.com/reviews/turno-review)                                                                                                                                     | L     |
| Beds24                   | from €15.50/mo + €0.55 per channel link                              | [Pricing](https://beds24.com/pricing.html)                                                                                                                                                                                                                                          | M     |
| Smoobu                   | €28–29/mo + €9.60 per extra unit                                     | The Flex plan adds a 0.9% booking fee. [Pricing](https://www.smoobu.com/en/pricing/)                                                                                                                                                                                                | H     |
| Host Tools               | $32/mo for 1 listing                                                 | [Pricing](https://hosttools.com/pricing/)                                                                                                                                                                                                                                           | M     |
| OwnerRez                 | $40/mo including the first property, sliding down to $2 per property | Owner statements and QuickBooks are paid add-ons. [Pricing](https://www.ownerrez.com/pricing)                                                                                                                                                                                       | H     |
| Hostaway                 | Quote only                                                           | Third-party estimate: about $125–175/mo for 1–4 listings, plus an onboarding fee that sources put at $100–1,000+ or $300–1,000+. [Roommaster](https://www.roommaster.com/blog/hostaway-pricing)                                                                                     | L     |
| Rentals United / Avantio | from $330/mo (10–50 listings) / about $250 minimum                   | Avantio's page mixes currencies.                                                                                                                                                                                                                                                    | H / M |
| Chekin (compliance)      | €3.95–7.95 per property per month                                    | Police registration, tourist tax and ID checks in Spain, Italy, Greece and Portugal. France, Germany and the UAE are "coming soon". [Pricing](https://chekin.com/en/pricing/)                                                                                                       | H     |

**Implication:** hosts will not pay for sync alone. Small hosts often say native iCal is enough ([BiggerPockets, 2021–22, stale](https://www.biggerpockets.com/forums/530-short-term-and-vacation-rental-discussion/topics/1008171-syncing-airbnb-and-vrbo-calendars), L). Incumbents that quote prices or charge minimum fees leave room for transparent self-serve pricing on _non-sync_ value.

### 2.3 Who is structurally advantaged, and why

| Advantage                                                                                       | Who holds it                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Why it matters                                                                                                                                                                                                                                                                            | Open to us?                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Airbnb Preferred / Preferred+ API status**                                                    | The 2025 list (16 Apr 2025) named 18 Preferred+ and 14 Preferred partners. The current page shows about 19 and about 21, plus about 317 "All partners" at the base tier. Preferred+ includes Guesty, Hostaway, Hospitable, Hostfully, Hostify, Lodgify, OwnerRez, Uplisting, Beds24, Channex, Tokeet, Rentals United and SuperHote. [Partners](https://www.airbnb.com/software-partners), [2025 list](https://news.airbnb.com/announcing-our-2025-preferred-software-partners/) | Real-time reservations, pricing, messaging and reviews. Airbnb scores partners on integration quality and features offered.                                                                                                                                                               | **No.** Airbnb's pages offer no way to apply. Vendors say partners join by invitation and that Airbnb is not taking requests; we found no official Airbnb statement either way ([Hospitable](https://hospitable.com/airbnb-partnerships)). M |
| **Booking.com connectivity tiers** (Standard, Advanced, Premier, and Premier Plus, new in 2026) | Smily (8 years in the top tier). Smoobu and Hospitable claim Premier Plus for 2026. About 600+ providers in total (vendor sources).                                                                                                                                                                                                                                                                                                                                             | Booking.com recommends higher-tier providers to properties.                                                                                                                                                                                                                               | **No.** Onboarding of new providers is paused with no reopening date, and individual properties cannot connect directly ([connect.booking.com](https://connect.booking.com/)). H                                                             |
| **Vrbo Elite / Preferred**                                                                      | Elite for 2026 (self-reported): OwnerRez (6th year), Hostaway, Lodgify. Preferred: NextPax and Homhero.                                                                                                                                                                                                                                                                                                                                                                         | API access to Vrbo's rates, content, messaging and reviews.                                                                                                                                                                                                                               | **No** public application route found ([Vrbo connectivity](https://partner.expediagroup.com/en-us/industries/vacation-rentals/vrbo-connectivity-solutions)). M                                                                               |
| **Exclusivity rules**                                                                           | Whoever is connected first.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Airbnb allows one PMS per account. Booking.com allows one provider per listing (reported by vendors; official docs say nothing). Vrbo puts a second tool into "Calendar Restricted" mode. Booking.com, Vrbo and Agoda hide or block iCal once a provider is connected.                    | These rules lock in incumbents. Anyone using Channex-style connectivity has to _displace_ the host's current tool. H/M                                                                                                                       |
| **PMS marketplaces**                                                                            | Hostaway (200+), Guesty, Hospitable, OwnerRez.                                                                                                                                                                                                                                                                                                                                                                                                                                  | Point tools grew by plugging into PMSs: PriceLabs, [Key Data](https://www.keydata.co/) (80+ PMS integrations) and Chekin (35+).                                                                                                                                                           | **With approval:** partner programs (see [integration doc §8](./integration-feasibility.md#8-pms-public-apis)).                                                                                                                              |
| **Per-platform cap enforcement**                                                                | Airbnb (London auto-block), French platforms.                                                                                                                                                                                                                                                                                                                                                                                                                                   | Each platform counts only _its own_ bookings ([Airbnb 1340](https://www.airbnb.com/help/article/1340); France's rule covers nights booked "par son intermédiaire", i.e. through that platform). Under Reg. 2024/1028, only the platform where a booking was made reports it (Recital 17). | **Nobody owns cross-channel counting** except a neutral tool, or an authority adding up data per registration number (our inference). This is our opening.                                                                                   |

**Unresolved structural question:** Airbnb charges a [15.5% host-only fee](https://www.airbnb.com/help/article/1857) to hosts who use property management software. We do not know whether an iCal-only tool counts (open question Q7). If it does not, staying "PMS-free" is itself a selling point for hosts on the split fee.

---

## 3. Target customer and segments

### 3.1 Ideal customer profile (from the brief)

- **Primary:** independent hosts and small property managers with 1–30 units. They list on 2+ platforms: Airbnb plus Booking.com and/or Vrbo, plus long-tail platforms such as Agoda, Holidu, Hipcamp and Plum Guide. They do **not** run a full channel manager.
- **Wedge:** hosts in regulated cities: London (90 nights), Paris (90; the French national range is 90–120 depending on the commune), Amsterdam (30, or 15 in some neighbourhoods), and EU registration areas under Reg. 2024/1028.

**Why this profile fits the evidence:** iCal is only usable by exactly these hosts.

- Booking.com iCal requires ≤20 room types, 1 unit per room type and no XML provider ([Partner Help snippet](https://partner.booking.com/en-us/help/rates-availability/extranet-calendar/syncing-your-bookingcom-calendar-third-party-calendars), M).
- Vrbo import works only for listings managed in the Dashboard ([Vrbo help](https://help.vrbo.com/articles/How-do-I-import-my-iCal-or-Google-calendar), H).
- Agoda requires single-unit room types ([Agoda](https://partnerhub.agoda.com/tr-tr/?p=103279), H).
- Expedia Group itself says small portfolios do not need a connectivity provider and suggests one only above 10 properties ([Expedia VR](https://partner.expediagroup.com/en-us/industries/vacation-rentals), M).

### 3.2 Segments

| ID  | Segment                                                                             | Fit                                                 | Why / evidence                                                                                                                                                                                                                                                                                                                | Priority              |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| S1  | Multi-channel hosts with 1–5 units in capped or registration cities                 | **Strong (wedge)**                                  | Legal cap is per property and platforms count only their own bookings (§4.2). Fines are concrete: Paris up to €10k per year over the cap.                                                                                                                                                                                     | Design partners first |
| S2  | Small property managers and co-hosts with 5–30 units and no channel manager         | Strong for sync health; money needs come in Phase 2 | Highest willingness to pay in the research (owner statements). Airbnb's Co-Host Network launched 16 Oct 2024 with 10k+ co-hosts in 10 countries ([Airbnb](https://news.airbnb.com/airbnb-2024-winter-release/), M).                                                                                                           | Design partners       |
| S3  | Single-unit hosts on two platforms outside regulated areas                          | Free tier                                           | Low willingness to pay; "native iCal is enough" (L).                                                                                                                                                                                                                                                                          | Acquisition funnel    |
| S4  | Long-tail and niche listers (Hipcamp, Glamping Hub, Plum Guide, Holidu/FeWo-direkt) | Good                                                | iCal is often the only option. Plum Guide _requires_ automated sync with every platform and may charge a fee for cancellations caused by calendar errors ([Plum Guide](https://help.plumguide.com/en/articles/4684255-calendar-sync-how-to-import-calendars-from-other-platforms-using-ical-links), M). Segment size unknown. | Opportunistic         |
| S5  | Hosts on a PMS or channel manager                                                   | Not now                                             | See §3.3; served later by PMS add-on connectors.                                                                                                                                                                                                                                                                              | Phase 3               |
| S6  | Large property managers (30+ units), hotels, multi-unit room types                  | Not for us                                          | See §3.3.                                                                                                                                                                                                                                                                                                                     | —                     |

### 3.3 Who we are not for

- **Hosts already on a channel manager or API-connected PMS.** For them, iCal mostly cannot reach their listings:
  - Booking.com hides iCal once an XML provider is connected (M).
  - Vrbo blocks import for listings managed through software, and Expedia's 2023 one-pager says such properties cannot sync calendars at all ([PDF](https://host.expediagroup.com/content/dam/unified/partner/documents/one-pagers/iCal_onepager_en-us.pdf), H).
  - OwnerRez says iCal must never run alongside a Vrbo API connection ([OwnerRez](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-vrbo), M).
  - Leftover Agoda iCal imports can overwrite a channel manager's inventory ([AirHost](https://support.airhost.co/en/articles/9000653-channel-agoda-channel-creation-synchronization-specifications), M).

  Phase 3 PMS add-on connectors may serve these hosts later.

- **Large property managers, hotels and multi-unit room types.** iCal models one unit. Booking.com and Agoda exclude multi-unit room types. These customers need API-grade sync and trust accounting, the domain of Track, Streamline and Escapia.
- **Hosts who want prevention, rate push, a unified inbox, listing management or a direct-booking site.** These are explicit non-goals (§8).
- **Airbnb Luxe listings.** Luxe does not support iCal in either direction ([OwnerRez](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-airbnb), M).
- **Furnished Finder-centric hosts.** Furnished Finder only imports Airbnb or Vrbo URLs and has no export ([Hospitable](https://help.hospitable.com/en/articles/10529437-sync-calendars-with-furnished-finder), M).
- **Single-platform hosts with no direct or offline stays.** They have no problem across platforms to solve.

---

## 4. Ranked problems with evidence

The ranking follows the brief. The pain-point research scored each problem on severity × frequency × willingness to pay, 1–5 each, using the researcher's own judgement:

| Problem                             | Score |
| ----------------------------------- | ----- |
| Double bookings                     | 60    |
| Reconciliation and owner statements | 60    |
| Night caps                          | 40    |
| Opaque sync errors                  | 40    |
| Notifications                       | 36    |
| PMS cost and lock-in                | 24    |
| Cleaning                            | 24    |
| Team access                         | 12    |

**Reconciliation ties for first place and has the highest willingness-to-pay score (5).** We defer it to Phase 2 not because it matters less, but for two reasons: iCal carries no money data, and the CSV formats are undocumented (Airbnb publishes no schema; Booking.com's headers are unverified). We need real sample files first.

| #   | Problem                                                     | Severity signal                                                                                                      | Frequency signal                                                                                       | Evidence quality                                              | Without an OTA partnership we can…                               |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1   | Double bookings from iCal lag and feeds that break silently | Airbnb fee of 10–50% (min $50), lost payout, Superhost risk (H)                                                      | About 30% of ~118 one-star PMS reviews cite sync, double-booking or connection failures; forum threads | Penalty and Airbnb lag H; other lags L; frequency directional | Detect, alert and monitor. **Not prevent.**                      |
| 2   | Night caps and registration across platforms                | Paris fines up to €10k/yr over cap (H); Amsterdam up to about €20.5k (L); delisting (Spain ordered 86k+ removals, M) | Share of multi-channel hosts in capped areas unknown                                                   | Rules H/M; segment size unknown                               | Count across channels, alert, optionally block through our feeds |
| 3   | Opaque sync errors and weak support                         | Hosts learn a feed is broken only when a double booking happens (L)                                                  | About 50% of one-star reviews cite support quality; about 30% cite sync                                | M (biased sample)                                             | Show a sync log, actionable errors and time since last success   |
| 4   | Fragmented view                                             | Low per incident                                                                                                     | Inferred from workarounds                                                                              | L                                                             | Provide a unified timeline and list (table stakes)               |

### 4.1 Double bookings from iCal lag and silently broken feeds

**Lag:**

| Platform       | Refresh behaviour                                                                                                                                                                                                                   | Conf.          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Airbnb         | Refreshes imported calendars every 3 hours. Manual refresh is rate-limited (no number published), and each calendar may update at a different time ([Airbnb 99](https://www.airbnb.com/help/article/99)).                           | H              |
| Booking.com    | About every 2 hours, with an "Import now" button ([FutureStay](https://www.futurestay.com/read/how-to-sync-airbnb-and-booking-com-calendars), secondary). An older community post says 3 times a day; a vendor blog says 2–6 hours. | L, conflicting |
| Vrbo           | The Owner app syncs every 30 minutes. Third parties report 60 minutes to 2 hours; plan for 30–120 minutes ([Vrbo](https://help.vrbo.com/articles/How-do-I-import-my-iCal-or-Google-calendar)).                                      | M              |
| Other channels | Many import every 4–6 hours, and export links can be cached for 1–2 hours ([OwnerRez](https://www.ownerrez.com/support/articles/channel-management-calendar-import-export-common-issues-questions)).                                | M              |

**Severity:**

- Airbnb treats a double booking as a host-caused cancellation, with a fee of 50% (under 48 hours before check-in), 25% (48 hours to 30 days) or 10% (over 30 days), minimum $50. The host also forfeits the payout, the dates are blocked, and suspension or loss of Superhost status is possible ([Airbnb 990](https://www.airbnb.com/help/article/990)). H
- Vrbo reportedly uses similar tiers plus a possible 7-day suspension (vendor summary). L

**Silent failures:**

- Resetting an export URL kills the old link immediately.
- Platforms stop polling after repeated failures.
- Some accounts never expose iCal at all ([RentTools](https://renttools.io/blog/airbnb-calendar-not-syncing), vendor blog, L).

The research documents 11 concrete causes of double bookings, including one-way links, ghost blocks, cut-offs at the end of the feed horizon and circular syncing (see the [integration doc](./integration-feasibility.md#11-ical-engineering-requirements)). M

**Frequency:**

- About 30% of ~118 one-star Trustpilot reviews across six PMSs cite sync, double-booking or channel-connection failures. This is the researcher's own multi-label coding of the first page of reviews per vendor ([Guesty 1-star](https://www.trustpilot.com/review/guesty.com?stars=1), [Hostaway 1-star](https://www.trustpilot.com/review/hostaway.com?stars=1)). Directional only.
- Hosts discuss the problem in forums ([AirHostsForum 2024–25](https://airhostsforum.com/t/need-recommendations-for-a-channel-manager-to-sync-calendars-etc/61028), M).
- Hostaway's blog cites a figure that "25% of property managers double-book in their first year". It is unverified and from a third party. **Do not use it in marketing.**

**What we do:** poll fast, monitor the health of each feed, detect overlaps across sources immediately, alert, and give each destination one hub export feed.

**What we cannot do:** shorten any platform's pull interval. Even API-connected tools get sync complaints: Hospitable reviewers report double bookings on Vrbo and Booking.com.

### 4.2 Night caps and registration across platforms (the wedge)

| Jurisdiction       | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Who enforces what                                                                                                                                                                                                                                                                  | Conf.                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| London             | s.25A: 90 nights per _premises_ per calendar year, counting all lettings ([legislation.gov.uk](https://www.legislation.gov.uk/ukpga/2015/20/notes/division/5/46))                                                                                                                                                                                                                                                                                                                                                                                        | Airbnb auto-blocks entire homes at 90 _Airbnb_ nights ([Airbnb 1340](https://www.airbnb.com/help/article/1340)). Nights on other channels are the host's job.                                                                                                                      | H                                   |
| Paris / France     | Paris: 90 days a year for a main residence since 1 Jan 2025 (cut from 120). Fines up to €10k per year over the cap, €5k for not registering, €100k for a second home without change-of-use authorisation ([paris.fr](https://www.paris.fr/en/pages/furnished-vacation-rentals-rules-to-follow-34993)). France: 90–120 depending on the commune ([service-public](https://www.service-public.gouv.fr/particuliers/vosdroits/F33175?lang=en)).                                                                                                             | Platforms deactivate the ad at the limit, counting only nights booked through them (2018 ministerial answer, [AN](https://www.assemblee-nationale.fr/dyn/15/questions/QANR5L15QE2065)). Airbnb's France page says the default is 90, which conflicts with service-public's 90–120. | H, conflict on the national default |
| Amsterdam          | 30 nights; permit and registration number required; notify the city before each stay ([Airbnb 860](https://www.airbnb.com/help/article/860)). 15 nights in parts of Centrum and De Pijp from 1 Apr 2026, but sources disagree on the final neighbourhood list ([NH Nieuws](https://www.nhnieuws.nl/nieuws/358522/regels-vakantieverhuur-in-amsterdam-vanaf-nu-strenger-dit-verandert-er), [Gemeenteblad](https://zoek.officielebekendmakingen.nl/gmb-2026-622.pdf)).                                                                                     | Airbnb does **not** auto-block.                                                                                                                                                                                                                                                    | M                                   |
| EU, Reg. 2024/1028 | Applies from 20 May 2026 (Art. 19). Platforms collect and display registration numbers. Each month they send nights, guests per night, guest country, registration number, address and URL to the national single digital entry point (SDEP). Small platforms (<4,250 listings) report quarterly ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1028/oj/eng)).                                                                                                                                                                                        | Only the platform where the booking was made reports it (Recital 17). Platforms do no cross-platform reconciliation.                                                                                                                                                               | H                                   |
| Spain              | Feb 2026: platforms ordered to remove 86k+ listings without a national number ([The Local](https://www.thelocal.es/20260204/spain-orders-removal-of-80000-more-illegally-listed-short-term-rentals)). On 19 May 2026 the Supreme Court (judgment 620/2026) partly annulled the national registration procedure. Regional registration stays mandatory, and the single window and data exchange were upheld ([Osborne Clarke](https://www.osborneclarke.com/es/insights/el-tribunal-supremo-anula-el-registro-nacional-de-alquileres-de-corta-duracion)). | Platforms remove listings.                                                                                                                                                                                                                                                         | M                                   |
| NYC (LL18)         | Platforms must verify registration before processing a booking. 3,500+ registered hosts in FY2026; renewals from Oct 2026 ([NYC OSE](https://www.nyc.gov/site/specialenforcement/registration-law/enforcement.page)).                                                                                                                                                                                                                                                                                                                                    | Platforms                                                                                                                                                                                                                                                                          | H                                   |
| England            | National registration scheme: Clyde & Co (Oct 2026) says it starts in March 2027 ([Clyde & Co](https://www.clydeco.com/en/insights/2026/10/england-s-short-let-registration-scheme-what-the-m)); another secondary source said Sep 2026–Apr 2027.                                                                                                                                                                                                                                                                                                        | Not yet decided                                                                                                                                                                                                                                                                    | L, conflicting                      |

**Frequency:** no data. We do not know how many multi-channel hosts sit in capped areas (open question Q3).

**Competitive gap:** we have not verified whether Hostaway, Guesty, Lodgify, Hospitable, Smoobu or Uplisting already offer cross-channel night counters with automatic blocking. **We must check this before claiming the feature as a differentiator.**

**What we do:**

- Count nights per property across all channels plus direct and manual stays.
- Alert at thresholds.
- Optionally publish a "limit reached" block in our export feeds, so every platform closes.

**What we cannot do:**

- Guarantee legal compliance.
- Know guest counts (iCal does not carry them).
- See past nights in Airbnb's feed, which reportedly shows only future dates. We must snapshot nights before they pass and seed the year-to-date count at onboarding.

### 4.3 Opaque sync errors and poor transparency

**Support and sync complaints:** about 50% of the ~118 one-star PMS reviews cite support quality (AI-only, slow or unreachable), and about 30% cite sync failures. Specific examples:

- a double booking with no alert (Smoobu, Dec 2025);
- missed booking notifications (Guesty, Jul 2026);
- cancelled bookings still blocking calendars (Lodgify, Sep 2026; Hostaway, May 2026) ([Smoobu 1-star](https://www.trustpilot.com/review/smoobu.com?stars=1)).

M, from a biased sample.

**Rating bias:** Trustpilot averages (Hostaway 4.8, Guesty 4.7, Lodgify 4.7, Smoobu 4.0, Hospitable 3.9, Uplisting 3.7) are inflated by solicited reviews. The negative tail tells us more but does not represent all customers.

**What we do:**

- Keep a sync log for each feed.
- Give actionable error messages (for example "URL returns 404: the link was probably regenerated on the platform").
- Show the age of the last successful fetch.
- Show when each destination last pulled _our_ export feed, from our access logs. This lets us flag a platform that has stopped polling. It is our own idea, still to be validated; we have not verified that the user-agents platforms send let us tell destinations apart.

### 4.4 Fragmented view

The evidence here is weakest (L). Hosts share iCal links or use third-party tools to give cleaners schedule visibility ([TouchStay](https://touchstay.com/blog/share-airbnb-calendar-with-cleaner)). Airbnb's hosting-team feature currently says the ability to create new teams has been disabled ([Airbnb 2513](https://www.airbnb.com/help/article/2513)). We treat a unified timeline and reservation list as **table stakes**, not a differentiator: free PMSs already offer one.

### 4.5 Problems we deliberately defer

| Problem (research score)                          | Decision                         | Reason                                                                                                                                                                                                                                     |
| ------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reconciliation, owner statements, tax splits (60) | Phase 2                          | iCal has no money data; needs real CSV samples. Recent one-star reviews cite statement errors at Guesty, Hostaway, OwnerRez and Hospitable ([Guesty 1-star](https://www.trustpilot.com/review/guesty.com?stars=1)), so this is a real gap. |
| Notifications and unified inbox (36)              | Alerts about our own events only | A unified inbox is impossible without APIs.                                                                                                                                                                                                |
| PMS cost, onboarding, lock-in (24)                | Positioning lever                | Self-serve, month-to-month, no onboarding fee. Reviews report Guesty onboarding taking 5 weeks to 6 months, and a $500 Hospitable onboarding fee.                                                                                          |
| Cleaning and turnover (24)                        | Not building                     | Commoditised: Turno is free for 1 property or about $10 per property (L).                                                                                                                                                                  |
| Team access (12)                                  | Covered by org roles             | Roles: owner, admin, manager, viewer.                                                                                                                                                                                                      |

---

## 5. Competitive landscape

| Player                                 | Segment                                        | Price signal                                                                                                                                                                                                            | How they connect to OTAs                                                                                       | What it means for us                                                                                                                                              |
| -------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native platform tools                  | Every host                                     | Free                                                                                                                                                                                                                    | iCal per platform; Airbnb's London counter covers Airbnb only                                                  | Our real baseline ("native iCal is enough"). We add health monitoring, conflict alerts and counts across channels.                                                |
| Spreadsheets / Google Calendar         | Small hosts                                    | Free                                                                                                                                                                                                                    | Manual entry; Google refreshes iCal about once a day                                                           | Status quo. Shows that hosts are willing to hand-maintain cross-channel data.                                                                                     |
| **Hospitable**                         | 1–N properties                                 | Essentials $0. Host $29 base + $10 per extra (max 2). Professional $59 + $15. Mogul $99 + $15 or $30 (sources conflict) ([help](https://help.hospitable.com/en/articles/4596748-hospitable-pricing-subscription-costs)) | Airbnb Preferred+. Claims Booking.com Premier Plus. Vrbo Partner Connection (rolling out unevenly in 2026).    | Set the $0 floor for API sync, so we must not compete on sync. API access requires a paid plan; sources disagree on which plan (Professional+ vs Host+).          |
| **Guesty**                             | Lite (1–3), Pro (4–199), Enterprise (200+)     | Lite from $9/listing. Pro quote-only (a third-party estimate of $40–72/listing is unverified).                                                                                                                          | Preferred+. Pro reaches 60–70+ channels. Owns Rentals United and Smily.                                        | The consolidator. Reviewers complain about owner-statement accuracy. Its Open API is off-limits to partners (see the integration doc).                            |
| **Hostaway**                           | 5–100 listings                                 | Quote-only (estimates in §2.2)                                                                                                                                                                                          | Airbnb Preferred+ (4th year, 2026); Vrbo Elite 2026                                                            | Phase 3 add-on target: the customer-key API is explicitly supported.                                                                                              |
| **OwnerRez**                           | 1–200+                                         | $40 including the first property, sliding to $2; add-ons                                                                                                                                                                | Direct APIs with Airbnb, Vrbo, Booking.com and Google VR; Preferred+; Vrbo Elite (6th year)                    | Strong with power users. Its API needs a partnership agreement for apps used on many accounts.                                                                    |
| **Lodgify**                            | Small hosts; website builder                   | About $16–103/mo (third-party; official page 403)                                                                                                                                                                       | Preferred+ (2025). Claims Vrbo Elite 2026, but reviewers say it connects Vrbo by iCal.                         | Conflicting evidence; its API terms are unverified.                                                                                                               |
| **Smoobu** (HomeToGo)                  | ≤20 units self-serve                           | €28 + €9.60 per unit                                                                                                                                                                                                    | Airbnb Preferred; claims Booking.com Premier Plus 2026                                                         | Owned by a channel. June 2026 outage noted in reviews.                                                                                                            |
| **Uplisting**                          | Small to mid                                   | £40 flat or 3% (≤4 properties); £16/listing (£90 floor); £13 (£208 floor)                                                                                                                                               | Preferred+                                                                                                     | Owner statements are a paid add-on (£40/mo or £8/listing).                                                                                                        |
| Hostfully / Hostify / iGMS             | Mid-market                                     | $15–25 per property + platform fee / $20 per rental / $1 per booked night or $38                                                                                                                                        | Preferred+ / Preferred+ / Preferred                                                                            | Crowded mid-market. Not our fight.                                                                                                                                |
| Beds24 / Host Tools / Tokeet / Zeevou  | Budget                                         | €15.50 / $32 / $134.90 for 10 units / free                                                                                                                                                                              | Preferred+ / Preferred / Preferred+ / iCal                                                                     | Low-cost incumbents. Beds24 is also infrastructure (API v2).                                                                                                      |
| Track / Streamline / Escapia / Avantio | Enterprise or 20+ units                        | Quote-only; Avantio about $250 minimum                                                                                                                                                                                  | Track Preferred+ (2025) and Vrbo Elite (2025); Streamline moved from Preferred+ to Preferred; trust accounting | Not our segment.                                                                                                                                                  |
| **Channex** (infrastructure)           | Sells to software builders only                | $130/mo + $0.50 per vacation-rental unit                                                                                                                                                                                | Airbnb Preferred+; Booking.com, Expedia and Agoda via provider selection                                       | Option for Phase 3 "Connected mode", which makes us a _replacement_ ([details](./integration-feasibility.md#7-third-party-connectivity-layers)).                  |
| Rentals United / NextPax / Zodomus     | Infrastructure                                 | From $330 / $350 minimum / €29 minimum                                                                                                                                                                                  | Certified channel APIs                                                                                         | Rentals United is now owned by Guesty, a competitor dependency.                                                                                                   |
| **Chekin**                             | EU compliance (Spain, Italy, Greece, Portugal) | €3.95–7.95 per property                                                                                                                                                                                                 | 35+ PMS integrations                                                                                           | Adjacent: police registration, tourist tax, ID checks. Our research did not show it counting nights. Possible partner. France and Germany are only "coming soon". |
| Turno / Properly / Breezeway           | Operations                                     | Free–$10 / $12.99 / $19.99                                                                                                                                                                                              | iCal or PMS                                                                                                    | Cleaning is commoditised. Don't build it.                                                                                                                         |
| PriceLabs / Wheelhouse / Beyond        | Pricing                                        | About $19.99/listing (third-party) / 1% or $19.99 / 1–2%                                                                                                                                                                | PMS APIs                                                                                                       | Proof that point tools integrated with PMSs can work. Out of scope for us.                                                                                        |
| AirDNA / Key Data                      | Data                                           | Demo or 403                                                                                                                                                                                                             | PMS data ("never scraped")                                                                                     | Out of scope. Airbnb API Terms §2.2 bans market-wide statistics built from Airbnb data.                                                                           |

**Evidence gap:** we found no competitor that markets night-cap counting across channels, but we did not check for one specifically (open question Q2).

---

## 6. Why not build a channel manager or PMS

1. **The floor is $0.** Hospitable Essentials gives API-grade sync for Airbnb, Vrbo and Booking.com plus an inbox and tasks for free, and Guesty Lite starts at $9/listing (H). A new channel manager would compete on price against free, while being technically weaker.
2. **Direct OTA APIs are closed to a new entrant** (H unless noted):
   - **Airbnb:** by invitation only. Its [API Terms](https://www.airbnb.com/terms/api) require a mutual NDA, a data-security review, mandatory features within 6 months of release, MFA and OWASP testing, patching within 7/30/90/180 days, and incident notice within 1 hour. Airbnb can terminate at will, and its liability is capped at USD 1,000.
   - **Booking.com:** paused, and it accepts no direct connections from properties.
   - **Expedia and Vrbo:** at their discretion, with requirements including PCI, Expedia Traveler Preference (ETP), Value Add Promotions and virtual cards.
   - **Agoda:** a partner questionnaire with no timeline.
   - **Google Vacation Rentals:** requires a booking website and a contract.
3. **A channel manager built only on iCal is structurally weaker.** Airbnb's 3-hour pull, no prices or restrictions in the feed, and blocks that "may or may not" be imported ([Airbnb 99](https://www.airbnb.com/help/article/99)) mean we could never honestly promise prevention. Any copy implying prevention creates liability.
4. **The white-label route turns us into a replacement, not an add-on:**
   - Channex allows one connection per Airbnb account.
   - Booking.com allows one provider per listing (vendor-reported).
   - Vrbo allows one tool to own the calendar, and removing a PMS can take up to 2 weeks through Vrbo support (second-hand).
   - The host must therefore disconnect their incumbent tool.
   - Costs: $130/mo fixed plus $0.50–1.00 per unit, Channex certification, and real Airbnb listings for testing (no sandbox).
   - Channex cannot create listings until at least its 2027 roadmap target.
   - Channex's own contract does not guarantee any connection will continue (§18.2, [policy](https://channex.io/policy)).
5. **Upkeep is heavy for 1–3 engineers.** Booking.com moved to token auth (Basic auth sunset 31 Dec 2025) and is retiring legacy Content endpoints on 31 Dec 2026. Smoobu's legacy API key sunsets on 31 Oct 2026. OwnerRez is phasing out permanent tokens.
6. **Support is the top complaint** in PMS reviews (about 50% of one-star reviews). As a channel manager, we would carry high-stakes support for other people's bookings.
7. **Incumbents absorb features and keep consolidating** (§2.1).
8. **Regulation.** A direct-booking engine could make us an "online short-term rental platform" under Reg. 2024/1028. That brings duties to collect registration numbers, run random checks and report to the SDEP, plus duties under the DSA ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1028/oj/eng), Art. 3(5) and Recital 8, M).

**What we give up (counter-evidence).** Prevention is what hosts most want. Forum replies note that API channel managers check availability before accepting a booking (M). The connectivity research recommended Channex _if_ the product must own sync. We accept that detection-only is weaker. We keep Connected mode as an opt-in option for Phase 3, decided on design-partner evidence (§11.4).

---

## 7. Value proposition and differentiation

> **For** hosts and small property managers who list the same homes on several platforms, **Stayledger is** the single ledger of every stay. It watches every calendar feed, warns you the moment two bookings collide or a feed goes quiet, and counts nights per property across every channel against your city's cap. It works with what you already have, with no switching, no passwords and no lock-in.

| Pillar                       | What the host gets                                                                                                                                                         | Why incumbents don't cover it (or evidence gap)                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Early warning**            | Overlaps across sources detected right after every fetch. Alerts carry the source, dates and a plain statement of the platform lag.                                        | Incumbents aim to prevent overlaps through APIs. iCal hosts have no detector today. Hosts report double bookings with no alert. |
| **Sync health you can see**  | Per feed: status, time since last success, error history, event-count anomalies; when each destination last pulled our feed (to validate).                                 | Opaque sync errors dominate one-star reviews (M).                                                                               |
| **One count per property**   | Nights counted across channels plus direct and manual stays, threshold alerts, an optional "limit reached" block to every platform, and registration numbers per property. | Platforms count only their own bookings (H). Whether PMSs do this is **unverified**.                                            |
| **One ledger of every stay** | A timeline across properties and a reservation list, including owner stays and offline bookings.                                                                           | Table stakes; free elsewhere.                                                                                                   |
| **Neutral and lightweight**  | Self-serve in minutes, month-to-month, no onboarding fee, transparent pricing. No OTA passwords, no scraping, no displacing the host's tools.                              | Billing, contracts and onboarding feature in about 30% and 15% of one-star reviews (M). Connectivity routes force a switch (H). |

**Claims we must never make:**

- "prevents double bookings";
- "guarantees compliance" or "legal advice";
- "official Airbnb, Booking.com or Vrbo integration or partner".

Describe feeds as the host's own authorised calendar exports. Keep platform names out of our product name: Airbnb API Terms §2.2(P) bans using "Airbnb" in product names for API users, and we apply the same caution generally.

---

## 8. MVP scope

Scope follows the decisions brief exactly. Eligibility limits are marked \*.

### In (MVP)

| Area                          | Scope                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iCal import                   | Airbnb; Booking.com\*; Vrbo\*; Agoda\*; Holidu; Hipcamp; Plum Guide; Glamping Hub; Interhome; FeWo-direkt; Expedia Partner Central (unverified); any RFC 5545 URL                                                                                                                         |
| iCal export                   | One feed per property per destination, with a URL ending in `.ics`, a revocable token, and a bookings-only or bookings-plus-blocks choice. Optional "limit reached" block.                                                                                                                |
| Manual entries                | Reservations (direct, offline, owner stays) and blocks                                                                                                                                                                                                                                    |
| Sync engine                   | Fast polling, lease-based scheduler, idempotent upsert by (org, listing, UID). Cancellation only after an event is missing on ≥2 consecutive successful fetches, inside the horizon and in the future. Guard against empty feeds; keep run history.                                       |
| Conflict detection and alerts | After every change; overlap across sources on property-local nights                                                                                                                                                                                                                       |
| Feed health                   | Sync log for each feed, actionable errors, time since last success                                                                                                                                                                                                                        |
| Views                         | Unified multi-property timeline and reservation list                                                                                                                                                                                                                                      |
| Compliance                    | Nights counted across channels and manual stays; configurable thresholds; registration number(s) per property; rule presets with source links and "last reviewed" dates, which hosts can override. Start with London, Paris and Amsterdam (compliance research suggests adding 1–2 more). |
| Accounts                      | Organisations, roles (owner, admin, manager, viewer), invitations, email and password auth                                                                                                                                                                                                |
| Plans                         | Plan entitlements and property limits enforced. **No payment gateway**; the Stripe integration point is documented only.                                                                                                                                                                  |

\* **Eligibility:**

- Booking.com iCal: only ≤20 room types with 1 unit each and no XML provider.
- Vrbo iCal: only Dashboard-managed listings.
- Agoda: only single-unit room types.

### Out (explicit non-goals for MVP)

- Unified guest inbox.
- Rate or price push.
- Listing content management.
- Direct-booking engine (it would make us a platform under Reg. 2024/1028).
- Payments.
- Owner accounting (Phase 2; needs real CSV samples).
- Any scraping or browser automation.
- Collecting OTA passwords.

### Later

| When           | What                                                                                                                                                                             | Tier                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Next milestone | Host-uploaded CSV/XLS imports through a column-mapping importer: Airbnb earnings CSV; Vrbo payment history, payout summary and bank deposits; Booking.com reservation statements | Available now (needs real sample files) |
| Phase 2        | Owner accounting and statements, payout reconciliation                                                                                                                           | Depends on the CSV importer             |
| Phase 3        | PMS add-on connectors (Hostaway first) and/or a Channex white-label "Connected mode" (opt-in)                                                                                    | Requires approval                       |
| Candidates     | Amsterdam reminder to notify the city before each stay; inbound mailbox for emailed Booking.com payout statements (feasibility unverified)                                       | To validate                             |
| Not planned    | Google Vacation Rentals (needs a booking site); parsing OTA notification emails (not legally cleared); direct OTA APIs                                                           | Not available / future                  |

---

## 9. Pricing hypothesis (PROVISIONAL, to validate)

> **Status: hypothesis only.** These are configurable placeholders from the decisions brief and have not been validated with any customer. The research found few direct willingness-to-pay data points.

| Plan | Price                                                | Includes                                                                                               |
| ---- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Free | €0                                                   | 1 property, sync and alerts                                                                            |
| Host | about €6 per property per month, up to 10 properties | Sync, alerts, export feeds, timeline, night-cap and registration tracking, up to 3 members             |
| Pro  | about €10 per property per month, unlimited          | Everything in Host plus limit enforcement in export feeds, unlimited members and roles, 10-minute sync |

Pro is deliberately priced above Host per property: an earlier draft priced Pro below Host, which would have made Host pointless for anyone with more than one property. Volume discounts, if any, should apply within a tier.

**Reference points:**

| Product                    | Price               |
| -------------------------- | ------------------- |
| Guesty Lite                | $9/listing          |
| Hospitable Host            | $29 base + $10      |
| Smoobu                     | €28 + €9.60/unit    |
| OwnerRez                   | $40, then sliding   |
| Chekin                     | €3.95–7.95/property |
| Properly                   | $12.99/property     |
| Uplisting owner statements | £8/listing          |

The pain-point research proposed free or low-cost for 1–2 units, and about $5–15 per unit for money and compliance modules aimed at property managers.

**Questions to validate:**

1. Pro costs less per property than Host but includes more. Is that an intended volume discount? If so, does Pro need a minimum (for example a base fee or a minimum number of properties) to avoid cannibalising Host?
2. Compliance is our wedge but sits only in Pro. Will a host with 1–3 units in a capped city upgrade, or should a compliance add-on be available on Host?
3. Should we price in EUR only, or also in GBP and USD? London is a core wedge city.
4. Will S3 hosts (single unit, two platforms) convert at all, or does Free mainly drive acquisition?
5. Is per-property pricing right for a co-host managing many owners' units, compared with per-account pricing like Host Tools?

---

## 10. Risks and mitigations

| #   | Risk                                                                                              | Evidence                                                                                                                         | Mitigation                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Hosts with 1–3 units won't pay; free incumbents set expectations                                  | Hospitable $0; "native iCal is enough" (L)                                                                                       | Lead with the compliance wedge and S2 managers; keep Free narrow; test willingness to pay early.                                                                       |
| R2  | Detection-only seen as not enough; we get blamed for double bookings                              | Airbnb 3h lag (H); prevention is what hosts want                                                                                 | Honest copy, lag shown on every alert, and buffer-day and Instant Book guidance. Connected mode is a possible Phase 3.                                                 |
| R3  | iCal eligibility shrinks the addressable market                                                   | Booking.com ≤20 room types × 1 unit, no XML (M); Vrbo Dashboard-only (H); Agoda single-unit (H)                                  | Check eligibility at onboarding and degrade gracefully to manual entries. Phase 3 connectors for PMS users.                                                            |
| R4  | Booking.com rejects our hub feed URL, so we can't push blocks or "limit reached" into Booking.com | Single vendor source, from about Mar 2025 (L)                                                                                    | Test live in week 1. If confirmed, drop the hub-export promise for Booking.com and fall back to alerts plus guided manual closing.                                     |
| R5  | Airbnb may not honour our _block_ events                                                          | Airbnb: nights merely blocked on another calendar "may or may not" be blocked (H)                                                | Test live how Airbnb treats our "limit reached" and manual-block events. Don't promise enforcement on Airbnb until tested.                                             |
| R6  | Feed formats change without notice                                                                | Airbnb cut feed content in Dec 2019 (M); fields undocumented                                                                     | Store raw snapshots, use configurable classification rules, alert on parser anomalies, contract tests on live samples.                                                 |
| R7  | Wrong night counts or stale rules create legal exposure                                           | Paris and France 90 vs 120 conflict; Amsterdam list disputed; Spain ruling (M)                                                   | Disclaimers, dated sources, rules the host can override, a small set of maintained jurisdictions, conservative counting (bookings plus manual stays; blocks excluded). |
| R8  | Leaked iCal URLs expose bookings plus confirmation codes and the last 4 phone digits              | URLs act as bearer secrets; whether OTA URLs can be regenerated is unverified                                                    | Encrypt URLs (AES-256-GCM, AAD = orgId), HMAC fingerprint, never log them, drop phone digits by default.                                                               |
| R9  | SSRF through URLs that users supply                                                               | OWASP guidance (H)                                                                                                               | SSRF-safe fetcher (see [integration doc §11](./integration-feasibility.md#11-ical-engineering-requirements)).                                                          |
| R10 | GDPR processor duties missed, which blocks property-manager sales                                 | Host is controller and we are processor (Art. 28, Art. 30(2); Art. 27 representative if established outside the EU/UK) (H)       | Publish a DPA, a sub-processor list and a security page before the first sale. Retention defaults.                                                                     |
| R11 | Polling too often gets us blocked                                                                 | No published fetch limits (L)                                                                                                    | Conditional GET, jitter, per-host rate limits, backoff.                                                                                                                |
| R12 | Competitors already offer, or soon ship, cross-channel caps                                       | Unverified (Q2)                                                                                                                  | Check competitors before launch; differentiate on neutrality and on serving hosts who have no PMS.                                                                     |
| R13 | Echo loops create false conflicts or phantom blocks                                               | Re-importing your own export and circular syncing are documented causes (M)                                                      | Tag each event's origin and filter per destination; detect our own UIDs; treat suspected echoes as such.                                                               |
| R14 | CSV importers are brittle (Phase 2)                                                               | No published schema; missing headers and mixed date formats reported (L)                                                         | Column mapping, versioned saved mappings, real samples before building.                                                                                                |
| R15 | PMS API terms are a gray area (Phase 3)                                                           | Guesty tells partners not to use the Open API; Hospitable personal tokens must not be shared; OwnerRez requires an agreement (H) | Get written confirmation per vendor; apply to partner programs; Airbnb data flow-down needs legal review.                                                              |
| R16 | Our evidence is biased                                                                            | Solicited Trustpilot reviews, a one-star-only sample, no Reddit, G2 or Capterra                                                  | Treat frequencies as directional; validate with interviews and pilot data.                                                                                             |

---

## 11. Validation plan

### 11.1 Design partners (proposal)

- **Who:** 10–15 design partners (proposed, not decided): about 5 from S1 (regulated cities: London, Paris, Amsterdam, plus Spain if possible), about 5 from S2 (small managers or co-hosts with 5–30 units and no channel manager), and 2–3 from S4 (long-tail platforms).
- **Screening:**
  - lists on 2+ platforms;
  - no channel manager on Booking.com or Vrbo;
  - Booking.com room types with single units;
  - willing to share sample export files and give us test listings.
- **Commitment:** 6–8 weeks of use (proposed), a weekly 15-minute check-in, and permission to use anonymised event and error telemetry.

### 11.2 Interview themes (before and after the pilot)

1. The current setup: platforms, how calendars are linked, who maintains them, and any tools or spreadsheets used.
2. The last double booking: cause, cost, how it was discovered, and what would have helped.
3. Broken feeds: has a link ever died silently, and how did they find out?
4. Caps and registration: does a cap apply, how do they count today, and how much does an overrun cost?
5. Money workflows: owner statements, reconciliation, tax, and which exports they download today (collect sample files for Phase 2).
6. Willingness to pay and tier fit: questions on price sensitivity, and reactions to Free, Host and Pro.
7. Concerns about trust: pasting iCal URLs, data handling, and fear of being "blamed" for sync.

### 11.3 What to measure during the pilot

| Metric                                                                                                                                           | Why                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Time to first healthy feed; feeds per property; share of properties with 2+ feeds                                                                | Onboarding friction and eligibility in practice |
| Feed-health incidents per 100 feed-weeks, by type (HTTP error, empty feed, stale, parse error)                                                   | Size of problem #1b and #3                      |
| Conflicts detected; time from the booking appearing in a source feed to our alert; share of real conflicts vs echoes or blocks (false positives) | Value and precision of detection                |
| Cancellation-inference errors (released too early, or phantom blocks kept)                                                                       | Correctness of the ≥2-fetch rule                |
| Destinations that import our export, and observed pull intervals per destination                                                                 | Whether the hub export works; real platform lag |
| Compliance: properties with rules set; alerts fired; alerts acted on; "limit reached" blocks published and honoured per platform                 | Strength of the wedge                           |
| Weekly active orgs; alerts opened; support tickets per org                                                                                       | Engagement and support load                     |
| Stated willingness to pay plus conversion intent at the end of the pilot                                                                         | Pricing hypothesis                              |

### 11.4 What would change our mind (decision rules, proposed thresholds)

| If we observe…                                                                                            | Then…                                                                                     |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Most screened prospects already run a channel manager or can't use Booking.com or Vrbo iCal               | Bring the PMS add-on (Phase 3a) forward and re-target S5.                                 |
| Partners rank owner statements and reconciliation above caps and sync health, and would pay more for them | Bring Phase 2 forward; target S2 managers.                                                |
| Booking.com rejects our feed URL, or Airbnb ignores our block events                                      | Drop the "limit reached via feeds" promise for those platforms; keep counting and alerts. |
| Partners consistently say "alerts are not enough; I need prevention" and would switch tools to get it     | Run a Channex Connected-mode spike (Phase 3b) with explicit "replacement" positioning.    |
| A major PMS already offers cross-channel cap counting                                                     | Reposition compliance as "for hosts without a PMS"; lead with sync health.                |
| Fewer than about a third of pilot properties are in capped or registration areas                          | Treat compliance as a feature, not the wedge; broaden acquisition.                        |
| Few partners would pay ≥€5 per property                                                                   | Rework tiers (account-based, add-on compliance) or narrow to S2.                          |
| False-positive conflict alerts exceed about 10%                                                           | Fix classification and echo handling before launch; alert fatigue would kill trust.       |

### 11.5 Live-feed tests (week 1, blocking launch claims)

Run the platform checklist in the [integration doc §12](./integration-feasibility.md#12-verification-status) against design partners' real listings. Key checks:

- Airbnb: the block SUMMARY text, export horizon, URL regeneration, and whether imported blocks are honoured.
- Booking.com: event text, whether booked and closed dates can be told apart, and whether our URL is accepted.
- Vrbo: export contents and tentative handling.

---

## 12. Open questions

| #   | Question                                                                                                                                                          | Owner          | How to resolve                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------- |
| Q1  | Does Booking.com accept a SaaS-hosted iCal URL for import, and what exactly does its export contain (for example the "CLOSED - Not available" text)?              | Eng            | Live test                              |
| Q2  | Do Hostaway, Guesty, Lodgify, Hospitable, Smoobu or Uplisting already offer night-cap counting across channels with auto-blocking?                                | Product        | Desk research plus trials              |
| Q3  | How many hosts with 1–30 units list on 2+ platforms without a channel manager, and how many are in capped or registration areas?                                  | Product        | Market data plus screening funnel      |
| Q4  | Paris and France: is the national default 90 or 120 days? What is the final Amsterdam 15-night neighbourhood list? When does England's registration scheme start? | Product/legal  | Primary legal texts                    |
| Q5  | Which EU member states had working SDEPs and designated areas by Oct 2026?                                                                                        | Product/legal  | Commission and national portals        |
| Q6  | Can hosts regenerate or revoke OTA iCal export URLs? (This decides our breach playbook.)                                                                          | Eng            | Live test per platform                 |
| Q7  | Does Airbnb's host-only fee requirement apply to hosts who use only iCal tools, and when does the phase-out of the split fee end?                                 | Product        | Airbnb support or help updates         |
| Q8  | Real column headers and language variants of the Airbnb earnings, Booking.com statement/payout and Vrbo payout exports                                            | Eng            | Design-partner sample files            |
| Q9  | Will Hostaway confirm in writing that a multi-tenant SaaS may use customer-generated keys, and may Airbnb-sourced data flow to us (API Terms §2.2(E))?            | Legal/BD       | Written confirmation plus legal review |
| Q10 | Where will the company be established (Art. 27 EU/UK representative; data-transfer mechanism)?                                                                    | Founders/legal | Decision                               |
| Q11 | Should compliance be on Host as an add-on, and does Pro need a minimum?                                                                                           | Product        | Pricing interviews                     |
| Q12 | Can we reliably tell which platform is pulling our export feeds (user-agent or IP), to show "last pulled by destination"?                                         | Eng            | Access-log analysis in the pilot       |
| Q13 | Is Chekin, or another EU compliance tool, a partner or a competitor for night counting?                                                                           | BD             | Conversation                           |
