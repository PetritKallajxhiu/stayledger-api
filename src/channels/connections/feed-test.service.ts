import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SYNC_ERROR_HELP, type TestFeedResult } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import type { TenantContext } from '../../common/http/request-context.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import {
  Organization,
  type OrganizationRecord,
} from '../../organizations/schemas/organization.schema.js';
import { FeedFetchError, toSyncFailure } from '../fetching/feed-fetch-error.js';
import { FeedSources } from '../fetching/feed-sources.js';
import { FeedUrlError, normalizeFeedUrl } from '../fetching/feed-url.js';
import { dateRange, interpretFeed } from '../ical/feed-interpreter.js';
import type { TestFeedDto } from './connection.dto.js';

/** Fetches and reads a calendar link without saving anything, so members can check it first. */
@Injectable()
export class FeedTestService {
  private readonly logger = new Logger(FeedTestService.name);
  private readonly allowPrivate: boolean;

  constructor(
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    private readonly sources: FeedSources,
    private readonly clock: Clock,
    config: AppConfig,
  ) {
    this.allowPrivate = config.get('FEED_FETCH_ALLOW_PRIVATE');
  }

  async test(tenant: TenantContext, dto: TestFeedDto): Promise<TestFeedResult> {
    const now = this.clock.now();
    try {
      const url = normalizeFeedUrl(dto.url, { allowPrivate: this.allowPrivate });
      // Without a property yet, date-times are read in the workspace's time zone.
      const organization = await this.organizations
        .findById(tenant.organizationObjectId, { timezone: 1 })
        .lean<Pick<OrganizationRecord, 'timezone'>>();
      const timezone = organization?.timezone ?? 'UTC';
      const response = await this.sources.forTest().fetch({
        url: url.toString(),
        timezone,
        now,
        etag: null,
        lastModified: null,
      });
      if (response.notModified) throw new FeedFetchError('http_error', response.httpStatus);
      const feed = interpretFeed(response.body, dto.channel, timezone);
      const active = feed.events.filter((event) => event.status !== 'cancelled');
      return {
        ok: true,
        eventCount: feed.total,
        reservations: active.filter((event) => event.kind === 'reservation').length,
        blocks: active.filter((event) => event.kind === 'block').length,
        range: dateRange(feed.events),
        error: null,
      };
    } catch (error) {
      const failure = this.toFailure(error);
      return {
        ok: false,
        eventCount: 0,
        reservations: 0,
        blocks: 0,
        range: null,
        error: {
          code: failure.code,
          message: SYNC_ERROR_HELP[failure.code],
          at: now.toISOString(),
          ...(failure.httpStatus !== null ? { httpStatus: failure.httpStatus } : {}),
        },
      };
    }
  }

  private toFailure(error: unknown): FeedFetchError {
    if (error instanceof FeedUrlError)
      return new FeedFetchError(error.code, null, { cause: error });
    return toSyncFailure(error, this.logger, null);
  }
}
