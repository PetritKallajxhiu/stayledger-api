import { SESSION_COOKIE, XSRF_COOKIE } from '@stayledger/contracts';
import type { CookieOptions, Response } from 'express';

export interface CookieSettings {
  secure: boolean;
}

function base(settings: CookieSettings): CookieOptions {
  return { secure: settings.secure, sameSite: 'lax', path: '/' };
}

/** httpOnly: never readable by scripts, so an XSS bug cannot exfiltrate the session. */
export function setSessionCookie(
  res: Response,
  token: string,
  maxAgeMs: number,
  settings: CookieSettings,
): void {
  res.cookie(SESSION_COOKIE, token, { ...base(settings), httpOnly: true, maxAge: maxAgeMs });
}

export function clearSessionCookie(res: Response, settings: CookieSettings): void {
  res.clearCookie(SESSION_COOKIE, { ...base(settings), httpOnly: true });
}

/** Readable by the SPA, which echoes it in the X-XSRF-TOKEN header (double-submit pattern). */
export function setXsrfCookie(res: Response, token: string, settings: CookieSettings): void {
  res.cookie(XSRF_COOKIE, token, { ...base(settings), httpOnly: false });
}
