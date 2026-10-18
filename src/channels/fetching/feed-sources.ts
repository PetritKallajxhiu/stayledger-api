import { Injectable } from '@nestjs/common';
import { todayIn } from '@stayledger/contracts';
import { AppConfig } from '../../config/app-config.js';
import { demoFeedBody, isDemoUrl } from './demo-feeds.js';
import { FeedFetchError } from './feed-fetch-error.js';
import type { FeedRequest, FeedResponse, FeedSource } from './feed-source.js';
import { FeedUrlError, normalizeFeedUrl } from './feed-url.js';
import { DEFAULT_FETCH_LIMITS, SafeHttpClient } from './safe-http-client.js';

/** Real calendar links, fetched through the SSRF-safe client. */
@Injectable()
export class HttpFeedSource implements FeedSource {
  private readonly allowPrivate: boolean;
  private readonly client: SafeHttpClient;

  constructor(config: AppConfig) {
    this.allowPrivate = config.get('FEED_FETCH_ALLOW_PRIVATE');
    this.client = new SafeHttpClient({ ...DEFAULT_FETCH_LIMITS, allowPrivate: this.allowPrivate });
  }

  async fetch(request: FeedRequest): Promise<FeedResponse> {
    let url: URL;
    try {
      // Stored links were validated when saved; re-checking keeps policy changes effective.
      url = normalizeFeedUrl(request.url, { allowPrivate: this.allowPrivate });
    } catch (error) {
      if (error instanceof FeedUrlError)
        throw new FeedFetchError(error.code, null, { cause: error });
      throw error;
    }
    return await this.client.get(url, { etag: request.etag, lastModified: request.lastModified });
  }
}

/** Generated demo calendars; never touches the network. */
@Injectable()
export class DemoFeedSource implements FeedSource {
  fetch(request: FeedRequest): Promise<FeedResponse> {
    // The executor turns generator errors (the deliberately failing feed) into a rejection.
    return new Promise((resolve) =>
      resolve({
        notModified: false,
        httpStatus: null,
        body: demoFeedBody(request.url, todayIn(request.timezone, request.now)),
        etag: null,
        lastModified: null,
      }),
    );
  }
}

/** Picks the source for a connection. Demo connections can only ever use generated feeds. */
@Injectable()
export class FeedSources {
  constructor(
    private readonly http: HttpFeedSource,
    private readonly demo: DemoFeedSource,
  ) {}

  forConnection(connection: { isDemo: boolean }, url: string): FeedSource {
    if (connection.isDemo !== isDemoUrl(url)) throw new FeedFetchError('invalid_url');
    return connection.isDemo ? this.demo : this.http;
  }

  /** Source for a link a member is testing before saving it. */
  forTest(): FeedSource {
    return this.http;
  }
}
