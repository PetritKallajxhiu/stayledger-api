import type { LookupAddress } from 'node:dns';
import { guardedLookup, isPublicAddress, type ResolveAll } from './address-policy.js';
import { FeedFetchError } from './feed-fetch-error.js';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '255.255.255.255',
    '224.0.0.1',
    '240.0.0.1',
    '192.0.2.10',
    '198.18.0.1',
    '::1',
    '::',
    'fd00::1',
    'fd00:ec2::254',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254',
    '::127.0.0.1',
    '64:ff9b::a00:1',
    '2002:a00:1::',
    '2001::1',
    '2001:db8::1',
    'not-an-ip',
  ])('rejects %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '151.101.1.140', '2a03:2880:f12f:83:face:b00c:0:25de', '::ffff:8.8.8.8'])(
    'allows the public address %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe('guardedLookup', () => {
  const resolver =
    (addresses: LookupAddress[]): ResolveAll =>
    (_hostname, _options, callback) =>
      callback(null, addresses);

  function lookup(allowPrivate: boolean, addresses: LookupAddress[], all = false) {
    return new Promise<{ error: Error | null; address: unknown; family?: number }>((resolve) =>
      guardedLookup(allowPrivate, resolver(addresses))(
        'feeds.example.com',
        { all },
        (error, address, family) => resolve({ error, address, family }),
      ),
    );
  }

  it('returns the validated public address the socket will connect to', async () => {
    const result = await lookup(false, [{ address: '151.101.1.140', family: 4 }]);
    expect(result).toEqual({ error: null, address: '151.101.1.140', family: 4 });
  });

  it('returns every address when asked for all of them', async () => {
    const addresses = [
      { address: '151.101.1.140', family: 4 },
      { address: '2a03:2880:f12f:83:face:b00c:0:25de', family: 6 },
    ];
    expect((await lookup(false, addresses, true)).address).toEqual(addresses);
  });

  it('blocks the host when any resolved address is private (DNS rebinding)', async () => {
    const result = await lookup(false, [
      { address: '151.101.1.140', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    expect(result.error).toBeInstanceOf(FeedFetchError);
    expect((result.error as FeedFetchError).code).toBe('blocked_destination');
  });

  it('skips the range check in allow-private mode', async () => {
    expect((await lookup(true, [{ address: '127.0.0.1', family: 4 }])).address).toBe('127.0.0.1');
  });

  it('reports an empty answer as not found', async () => {
    const result = await lookup(false, []);
    expect((result.error as NodeJS.ErrnoException).code).toBe('ENOTFOUND');
  });

  it('blocks localhost through the real resolver', async () => {
    const result = await new Promise<Error | null>((resolve) =>
      guardedLookup(false)('localhost', {}, (error) => resolve(error)),
    );
    expect((result as FeedFetchError).code).toBe('blocked_destination');
  });
});
