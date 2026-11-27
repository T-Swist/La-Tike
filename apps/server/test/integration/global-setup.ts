// globalSetup runs before setupFiles, so it loads apps/server/.env itself.
import 'dotenv/config';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';

const TEST_DB_NAME = 'latike_test';

/**
 * Drops and recreates the latike_test database, then applies every
 * migration. Refuses any database not named exactly latike_test, so a test
 * run can never wipe the dev database.
 */
export default async function globalSetup(): Promise<void> {
  const raw = process.env.TEST_DATABASE_URL;
  if (!raw) {
    throw new Error(`TEST_DATABASE_URL is not set. Point it at a database named ${TEST_DB_NAME}.`);
  }
  const dbName = decodeURIComponent(new URL(raw).pathname.replace(/^\//, ''));
  if (dbName !== TEST_DB_NAME) {
    throw new Error(
      `Refusing to run integration tests: TEST_DATABASE_URL names database "${dbName}", expected "${TEST_DB_NAME}".`,
    );
  }

  const adminUrl = new URL(raw);
  adminUrl.pathname = '/postgres';
  adminUrl.search = '';
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
  } finally {
    await admin.end();
  }

  execSync('pnpm exec prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, DATABASE_URL: raw },
    stdio: 'inherit',
  });
}
