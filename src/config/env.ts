import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const base64Key = (minBytes: number) =>
  z.string().refine((value) => Buffer.from(value, 'base64').length >= minBytes, {
    message: `must be base64 encoding at least ${minBytes} bytes (generate with: openssl rand -base64 ${minBytes})`,
  });

/**
 * Environment contract. The process refuses to start when it is not met, so
 * misconfiguration fails loudly at boot rather than at the first request.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    LOG_PRETTY: booleanFromString.optional(),

    MONGODB_URI: z.string().min(1),

    /** Origin of the web app, used for links in emails. */
    APP_URL: z.url().default('http://localhost:4200'),
    /** Public origin of this API, used to build export feed URLs that platforms fetch. */
    PUBLIC_API_URL: z.url().default('http://localhost:3000'),
    /** Comma-separated origins allowed for CORS. Empty = same-origin only (recommended). */
    CORS_ORIGINS: z.string().default(''),
    /** Express "trust proxy" setting: number of proxy hops in front of the API. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

    COOKIE_SECURE: booleanFromString.optional(),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(90).default(7),

    /** 32-byte key for AES-256-GCM encryption of stored secrets (calendar URLs, export tokens). */
    DATA_ENCRYPTION_KEY: base64Key(32),
    /** Key for HMAC fingerprints used to look secrets up without decrypting them. */
    DATA_HMAC_KEY: base64Key(32),

    MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default('Stayledger <no-reply@stayledger.local>'),

    SYNC_SCHEDULER_ENABLED: booleanFromString.default(true),
    /** Default polling interval per calendar connection; plans can only raise it. */
    SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(1440).default(15),
    SYNC_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
    /** Development/test only: allow fetching calendar URLs on private networks (e.g. a local test server). */
    FEED_FETCH_ALLOW_PRIVATE: booleanFromString.default(false),

    SWAGGER_ENABLED: booleanFromString.optional(),
    /** Per-IP request rate limits. Only end-to-end tests turn this off. */
    RATE_LIMIT_ENABLED: booleanFromString.default(true),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.FEED_FETCH_ALLOW_PRIVATE) {
        ctx.addIssue({
          code: 'custom',
          path: ['FEED_FETCH_ALLOW_PRIVATE'],
          message: 'must be false in production',
        });
      }
      if (env.COOKIE_SECURE === false) {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SECURE'],
          message: 'must be true in production',
        });
      }
      if (!env.RATE_LIMIT_ENABLED) {
        ctx.addIssue({
          code: 'custom',
          path: ['RATE_LIMIT_ENABLED'],
          message: 'must be true in production',
        });
      }
      if (env.MAIL_TRANSPORT === 'log') {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_TRANSPORT'],
          message: 'use smtp in production',
        });
      }
    }
    if (env.MAIL_TRANSPORT === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'required when MAIL_TRANSPORT=smtp',
      });
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    LOG_PRETTY: env.LOG_PRETTY ?? env.NODE_ENV === 'development',
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    CORS_ORIGINS: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  }));

export type Env = z.output<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}
