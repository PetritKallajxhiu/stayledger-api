import { XSRF_COOKIE, XSRF_HEADER } from '@stayledger/contracts';
import type { NextFunction, Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { setXsrfCookie } from '../auth/cookies.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Double-submit CSRF protection on top of SameSite=Lax cookies.
 *
 * Every response ensures an `XSRF-TOKEN` cookie exists; every state-changing
 * request must echo it in `X-XSRF-TOKEN`. A cross-site page can make the
 * browser send our cookies but cannot read them, so it cannot forge the header.
 * Angular's HttpClient does the echoing automatically.
 */
export function csrfMiddleware(options: { secure: boolean }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Calendar platforms fetch export feeds anonymously; they need no browser token.
    if (req.method === 'GET' && req.path.startsWith('/api/v1/feeds/')) return next();

    let token: unknown = req.cookies?.[XSRF_COOKIE];
    if (typeof token !== 'string' || token.length < 32) {
      token = randomBytes(32).toString('base64url');
      setXsrfCookie(res, token as string, options);
      // A brand-new token cannot have been echoed yet, so unsafe requests fail below.
      req.cookies = { ...req.cookies, [XSRF_COOKIE]: undefined };
    }

    if (SAFE_METHODS.has(req.method)) return next();

    const header = req.get(XSRF_HEADER);
    const cookie: unknown = req.cookies?.[XSRF_COOKIE];
    if (typeof header === 'string' && typeof cookie === 'string' && equal(header, cookie))
      return next();

    res.status(403).type('application/problem+json').json({
      type: 'about:blank',
      title: 'Forbidden',
      status: 403,
      code: 'csrf_invalid',
      detail:
        'Your session security token is missing or out of date. Reload the page and try again.',
    });
  };
}
