# 0004 — Server-side sessions in httpOnly cookies with double-submit CSRF

**Status:** Accepted (2026-10-18)

## Context

The web app and the API are served from the same site (the web app proxies `/api` in development; a reverse proxy does the same in production). We need sign-in, sign-out everywhere, password reset that kills existing sessions, and protection against token theft through XSS.

## Decision

- **Sessions:** a random 256-bit token in an `httpOnly`, `SameSite=Lax`, `Secure` (in production) cookie named `sl_session`. The database stores only its SHA-256 hash with an absolute expiry (30 days, TTL-indexed) and an idle timeout (7 days).
- **CSRF:** SameSite=Lax plus the double-submit pattern. The API sets a readable `XSRF-TOKEN` cookie; every POST/PUT/PATCH/DELETE must echo it in `X-XSRF-TOKEN`. Angular's `HttpClient` does this natively.
- **Passwords:** Argon2id (19 MiB, t=2, p=1), minimum 12 characters, a small blocklist of common passwords, and no email in the password.
- **Email verification before first sign-in**, with single-use hashed tokens (24 h). Following the link asks for the password chosen at sign-up, so a link alone cannot activate an account (for instance after someone else signed up with the address). Sign-up, resend and forgot-password answer identically whether or not an account exists.
- **Brute force:** per-IP rate limits on auth routes plus a 15-minute lock per email address after 5 failed password checks (sign-in, email verification and password change).
- **Revocation:** sign-out deletes the session; a password reset deletes all sessions; a password change deletes all others; users can list and revoke sessions.

## Alternatives considered

- **JWT access + refresh tokens**: stateless verification is not needed at this scale, revocation needs a denylist anyway, and storing tokens in JavaScript-readable storage exposes them to XSS.
- **A hosted identity provider** (Auth0, Cognito, Clerk): faster for SSO and MFA, but adds a vendor, costs, and another data processor for guest-adjacent data. It remains an option once SSO or MFA is a customer requirement; the `SessionAuthGuard` is the single integration point.

## Consequences

- Every request to an authenticated route costs one indexed lookup (and a write at most every five minutes).
- The API and web must share a site. A cross-site deployment would need `SameSite=None` and an explicit CORS allow-list (`CORS_ORIGINS`), which the code supports but is not the default.
- MFA is not implemented in the MVP.
