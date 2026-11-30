import { z } from 'zod';

const secret = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .min(32, `${name} must be at least 32 characters`)
    .refine((v) => !/change[-_ ]?me|your[-_]|secret$/i.test(v), {
      message: `${name} still has a placeholder value`,
    });

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

/**
 * Every setting the server reads. Validated once at startup; the process
 * refuses to start when anything is missing, in every environment. There
 * are no default secrets.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string({ error: 'DATABASE_URL is required' }).min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string({ error: 'REDIS_URL is required' }).min(1, 'REDIS_URL is required'),
  JWT_SECRET: secret('JWT_SECRET'),
  JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),
  TICKET_QR_SECRET: secret('TICKET_QR_SECRET'),
  CORS_ORIGINS: csv,
  CORS_WILDCARD_DOMAINS: csv,
  /** How long a session lasts without a refresh. Every refresh renews it. Default 30 days. */
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).default(60 * 60 * 24 * 30),
  /** Who sends sign-in codes. "console" only logs them, for development. */
  SMS_PROVIDER: z.enum(['console']).default('console'),
  /** Where the organizer portal runs; activation links point here. Required in production. */
  PORTAL_URL: z.url({ error: 'PORTAL_URL must be a full URL' }).default('http://localhost:3002'),
});

export type Env = z.infer<typeof envSchema>;

/** For ConfigModule.forRoot({ validate }). Throws one readable list of problems. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Invalid server configuration:\n${problems.join('\n')}`);
  }
  if (parsed.data.JWT_SECRET === parsed.data.JWT_REFRESH_SECRET) {
    throw new Error('Invalid server configuration:\n  - JWT_REFRESH_SECRET must differ from JWT_SECRET');
  }
  if (parsed.data.NODE_ENV === 'production' && !raw.PORTAL_URL) {
    throw new Error(
      'Invalid server configuration:\n  - PORTAL_URL is required in production (activation links point to it)',
    );
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'console') {
    throw new Error(
      'Invalid server configuration:\n  - SMS_PROVIDER=console only logs sign-in codes; choose a real provider in production',
    );
  }
  return parsed.data;
}
