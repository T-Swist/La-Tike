// Runs before each integration test file. Loads apps/server/.env, points the
// app at the test database, and fills test-only secrets so the env schema
// passes. These values exist only in test processes.
import 'dotenv/config';

/** Integration tests use this Redis database only, and flush it between tests. */
export const TEST_REDIS_DB = 15;

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (process.env.REDIS_URL) {
  const url = new URL(process.env.REDIS_URL);
  url.pathname = `/${TEST_REDIS_DB}`;
  process.env.REDIS_URL = url.toString();
}
process.env.JWT_SECRET ??= 'test-only-access-token-signing-key-000000';
process.env.JWT_REFRESH_SECRET ??= 'test-only-refresh-token-signing-key-00000';
process.env.TICKET_QR_SECRET ??= 'test-only-ticket-qr-signing-key-0000000000';
