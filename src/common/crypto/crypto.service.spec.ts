import { AppConfig } from '../../config/app-config.js';
import { CryptoService } from './crypto.service.js';

function service(): CryptoService {
  const values: Record<string, string> = {
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    DATA_HMAC_KEY: Buffer.alloc(32, 9).toString('base64'),
  };
  return new CryptoService({ get: (key: string) => values[key] } as unknown as AppConfig);
}

describe('CryptoService', () => {
  const crypto = service();

  it('round-trips secrets and uses a fresh IV each time', () => {
    const url = 'https://www.airbnb.com/calendar/ical/123.ics?s=secret';
    const a = crypto.encrypt(url, 'org-1');
    const b = crypto.encrypt(url, 'org-1');
    expect(a).not.toBe(b);
    expect(a).not.toContain('airbnb');
    expect(crypto.decrypt(a, 'org-1')).toBe(url);
  });

  it('refuses to decrypt under another tenant or after tampering', () => {
    const payload = crypto.encrypt('secret', 'org-1');
    expect(() => crypto.decrypt(payload, 'org-2')).toThrow();
    const parts = payload.split('.');
    parts[2] = Buffer.from('tampered').toString('base64url');
    expect(() => crypto.decrypt(parts.join('.'), 'org-1')).toThrow();
  });

  it('fingerprints deterministically and hashes tokens', () => {
    expect(crypto.fingerprint('x')).toBe(crypto.fingerprint('x'));
    expect(crypto.fingerprint('x')).not.toBe(crypto.fingerprint('y'));
    expect(crypto.hashToken('abc')).toHaveLength(64);
    expect(crypto.token(32)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(crypto.safeEqual('same', 'same')).toBe(true);
    expect(crypto.safeEqual('same', 'diff')).toBe(false);
  });
});
