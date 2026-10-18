export interface FeedRequest {
  /** Decrypted feed URL. Never log it. */
  url: string;
  /** Time zone of the property the feed belongs to. */
  timezone: string;
  now: Date;
  /** Conditional-GET validators from the last successful fetch. */
  etag: string | null;
  lastModified: string | null;
}

export type FeedResponse =
  | { notModified: true; httpStatus: number | null }
  | {
      notModified: false;
      httpStatus: number | null;
      body: Buffer;
      etag: string | null;
      lastModified: string | null;
    };

/**
 * Where calendar bytes come from: the network for real connections, an
 * in-process generator for demo connections. Failures are thrown as
 * `FeedFetchError`.
 */
export interface FeedSource {
  fetch(request: FeedRequest): Promise<FeedResponse>;
}
