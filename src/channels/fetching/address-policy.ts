import ipaddr from 'ipaddr.js';
import { lookup as dnsLookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import type { LookupFunction } from 'node:net';
import { FeedFetchError } from './feed-fetch-error.js';

/**
 * True only for globally routable unicast addresses. Everything ipaddr.js
 * classifies otherwise is rejected: loopback, private, link-local (cloud
 * metadata endpoints), unique-local, carrier-grade NAT, reserved, multicast,
 * unspecified, broadcast, NAT64, 6to4, Teredo and friends. IPv4-mapped IPv6
 * addresses are judged as the IPv4 address they carry.
 */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let parsed = ipaddr.parse(address);
  if (parsed instanceof ipaddr.IPv6) {
    if (parsed.isIPv4MappedAddress()) parsed = parsed.toIPv4Address();
    // ::/96 holds the deprecated IPv4-compatible form (e.g. ::127.0.0.1), which ipaddr.js calls unicast.
    else if (parsed.parts.slice(0, 6).every((part) => part === 0)) return false;
  }
  return parsed.range() === 'unicast';
}

export type ResolveAll = (
  hostname: string,
  options: LookupAllOptions,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

const resolveWithDns: ResolveAll = (hostname, options, callback) =>
  dnsLookup(hostname, options, callback);

/**
 * DNS lookup for outgoing feed requests. Every resolved address must be
 * public; the socket then connects to exactly the addresses validated here,
 * so a second resolution cannot swap in a private address (no TOCTOU).
 * `allowPrivate` (development and tests only) skips the range check.
 */
export function guardedLookup(
  allowPrivate: boolean,
  resolve: ResolveAll = resolveWithDns,
): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '');
      const first = addresses[0];
      if (!first) {
        const notFound: NodeJS.ErrnoException = new Error('No addresses found');
        notFound.code = 'ENOTFOUND';
        return callback(notFound, '');
      }
      if (!allowPrivate && addresses.some((entry) => !isPublicAddress(entry.address))) {
        return callback(new FeedFetchError('blocked_destination'), '');
      }
      if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    });
  };
}
