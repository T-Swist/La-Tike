// Runs before each integration test file. Loads apps/server/.env, points the
// app at the test database, and fills test-only secrets so the env schema
// passes. These values exist only in test processes.
import 'dotenv/config';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ??= 'test-only-access-token-signing-key-000000';
process.env.JWT_REFRESH_SECRET ??= 'test-only-refresh-token-signing-key-00000';
process.env.TICKET_QR_SECRET ??= 'test-only-ticket-qr-signing-key-0000000000';
