import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';

/** A PrismaClient on TEST_DATABASE_URL (validated by global-setup). */
export function testPrisma(): PrismaClient {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error('TEST_DATABASE_URL is not set');
  const pool = new Pool({ connectionString });
  const client = new PrismaClient({ adapter: new PrismaPg(pool) });
  const disconnect = client.$disconnect.bind(client);
  // End the pool with the client so jest can exit cleanly.
  Object.assign(client, {
    $disconnect: async () => {
      await disconnect();
      await pool.end();
    },
  });
  return client;
}

/**
 * Empties every table except Prisma's migration ledger and reference data
 * seeded by migrations (categories). Uses
 * session_replication_role = replica to skip triggers and foreign-key checks,
 * so table order doesn't matter (needs the superuser role the local Docker
 * Postgres provides).
 */
export async function resetData(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
    await tx.$executeRawUnsafe(`
      DO $$
      DECLARE t text;
      BEGIN
        FOR t IN SELECT tablename FROM pg_tables
                 WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'categories')
        LOOP
          EXECUTE format('DELETE FROM %I', t);
        END LOOP;
      END $$`);
  });
}
