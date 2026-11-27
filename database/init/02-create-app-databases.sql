-- Databases for the new NestJS server (apps/server). Runs only when the
-- Postgres volume is created for the first time. On an existing volume, run
-- once by hand (see DEV_SETUP.md):
--   docker compose exec postgres createdb -U latike latike
--
-- latike_test is dropped and recreated by the integration test setup itself.
-- latike_db (POSTGRES_DB) stays for the old Express server until Phase 4.
CREATE DATABASE latike;
