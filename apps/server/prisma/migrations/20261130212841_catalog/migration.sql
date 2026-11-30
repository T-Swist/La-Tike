-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USD', 'LRD');

-- CreateEnum
CREATE TYPE "OrganizerStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'SALES_CLOSED', 'ENDED', 'ARCHIVED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZER_APPLIED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZER_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZER_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZER_SUSPENDED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZER_TRUST_CHANGED';
ALTER TYPE "AuditAction" ADD VALUE 'EVENT_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'EVENT_PUBLISHED';
ALTER TYPE "AuditAction" ADD VALUE 'EVENT_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'EVENT_CANCELLED';
ALTER TYPE "AuditAction" ADD VALUE 'EVENT_ARCHIVED';

-- CreateTable
CREATE TABLE "organizers" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "contactPhone" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "city" TEXT,
    "status" "OrganizerStatus" NOT NULL DEFAULT 'PENDING',
    "isTrusted" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venues" (
    "id" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "mapUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "categoryId" TEXT NOT NULL,
    "venueId" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "onlineUrl" TEXT,
    "currency" "Currency" NOT NULL,
    "timeZone" TEXT NOT NULL DEFAULT 'Africa/Monrovia',
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_sessions" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_types" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sessionId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priceMinor" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "salesStartAt" TIMESTAMP(3),
    "salesEndAt" TIMESTAMP(3),
    "minPerOrder" INTEGER NOT NULL DEFAULT 1,
    "maxPerOrder" INTEGER NOT NULL DEFAULT 10,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ticket_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizers_slug_key" ON "organizers"("slug");

-- CreateIndex
CREATE INDEX "organizers_status_idx" ON "organizers"("status");

-- CreateIndex
CREATE INDEX "organizers_createdById_idx" ON "organizers"("createdById");

-- CreateIndex
CREATE INDEX "venues_organizerId_idx" ON "venues"("organizerId");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "events_slug_key" ON "events"("slug");

-- CreateIndex
CREATE INDEX "events_organizerId_idx" ON "events"("organizerId");

-- CreateIndex
CREATE INDEX "events_status_idx" ON "events"("status");

-- CreateIndex
CREATE INDEX "events_categoryId_idx" ON "events"("categoryId");

-- CreateIndex
CREATE INDEX "event_sessions_eventId_idx" ON "event_sessions"("eventId");

-- CreateIndex
CREATE INDEX "event_sessions_startsAt_idx" ON "event_sessions"("startsAt");

-- CreateIndex
CREATE INDEX "ticket_types_eventId_idx" ON "ticket_types"("eventId");

-- CreateIndex
CREATE INDEX "ticket_types_sessionId_idx" ON "ticket_types"("sessionId");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "organizers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "organizers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "organizers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_sessions" ADD CONSTRAINT "event_sessions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "event_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Rules Prisma can't express (documented on the models in schema.prisma).
-- Trigger errors start with a token; the server maps it to a 409 with a
-- friendly sentence (src/events/event-violation.ts). Never shown raw.
-- ---------------------------------------------------------------------------

-- Organizers
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_contact_phone_e164" CHECK ("contactPhone" ~ '^[+][1-9][0-9]{6,14}$');
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_contact_email_lowercase" CHECK ("contactEmail" = lower("contactEmail"));
-- One application waiting for review per person.
CREATE UNIQUE INDEX "organizers_one_pending_per_user" ON "organizers"("createdById") WHERE "status" = 'PENDING';

-- Sessions and ticket types
ALTER TABLE "event_sessions" ADD CONSTRAINT "event_sessions_ends_after_start" CHECK ("endsAt" > "startsAt");
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_price_not_negative" CHECK ("priceMinor" >= 0);
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_capacity_positive" CHECK ("capacity" > 0);
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_order_limits" CHECK ("minPerOrder" >= 1 AND "maxPerOrder" >= "minPerOrder");
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_sales_window" CHECK ("salesStartAt" IS NULL OR "salesEndAt" IS NULL OR "salesEndAt" > "salesStartAt");

-- Event lifecycle: allowed status changes, completeness before review or
-- publishing, and no currency change once the event has left DRAFT.
CREATE FUNCTION latike_event_guard() RETURNS trigger AS $$
DECLARE allowed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'EVENT_TRANSITION_INVALID: new events start as DRAFT';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."currency" <> OLD."currency" AND OLD."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'EVENT_CURRENCY_LOCKED: event % is %', OLD."id", OLD."status";
  END IF;

  IF NEW."status" <> OLD."status" THEN
    allowed := CASE OLD."status"
      WHEN 'DRAFT'          THEN NEW."status" IN ('PENDING_REVIEW', 'PUBLISHED', 'CANCELLED')
      WHEN 'PENDING_REVIEW' THEN NEW."status" IN ('DRAFT', 'PUBLISHED', 'CANCELLED')
      WHEN 'PUBLISHED'      THEN NEW."status" IN ('SALES_CLOSED', 'ENDED', 'CANCELLED')
      WHEN 'SALES_CLOSED'   THEN NEW."status" IN ('PUBLISHED', 'ENDED', 'CANCELLED')
      WHEN 'ENDED'          THEN NEW."status" = 'ARCHIVED'
      WHEN 'CANCELLED'      THEN NEW."status" = 'ARCHIVED'
      ELSE false
    END;
    IF NOT allowed THEN
      RAISE EXCEPTION 'EVENT_TRANSITION_INVALID: % -> %', OLD."status", NEW."status";
    END IF;

    IF NEW."status" IN ('PENDING_REVIEW', 'PUBLISHED') AND OLD."status" IN ('DRAFT', 'PENDING_REVIEW') THEN
      IF (NOT NEW."isOnline" AND NEW."venueId" IS NULL)
         OR NOT EXISTS (SELECT 1 FROM "event_sessions" WHERE "eventId" = NEW."id")
         OR NOT EXISTS (SELECT 1 FROM "ticket_types" WHERE "eventId" = NEW."id") THEN
        RAISE EXCEPTION 'EVENT_INCOMPLETE: event % needs a venue or online flag, a session and a ticket type', NEW."id";
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "events_guard" BEFORE INSERT OR UPDATE ON "events"
  FOR EACH ROW EXECUTE FUNCTION latike_event_guard();

-- Sessions and ticket types can't be added, changed or removed once their
-- event has ended, been cancelled or been archived. Checks the old and the
-- new event, so a row can't be moved out of (or into) such an event.
CREATE FUNCTION latike_assert_event_open(event_id text) RETURNS void AS $$
DECLARE s text;
BEGIN
  IF event_id IS NULL THEN RETURN; END IF;
  SELECT "status"::text INTO s FROM "events" WHERE "id" = event_id;
  IF s IN ('ENDED', 'CANCELLED', 'ARCHIVED') THEN
    RAISE EXCEPTION 'EVENT_%: event % is %', s, event_id, lower(s);
  END IF;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION latike_event_child_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM latike_assert_event_open(OLD."eventId"); END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM latike_assert_event_open(NEW."eventId");
    IF TG_TABLE_NAME = 'ticket_types' AND NEW."sessionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "event_sessions" WHERE "id" = NEW."sessionId" AND "eventId" = NEW."eventId"
    ) THEN
      RAISE EXCEPTION 'TICKET_TYPE_SESSION_MISMATCH: session % is not part of event %', NEW."sessionId", NEW."eventId";
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "event_sessions_guard" BEFORE INSERT OR UPDATE OR DELETE ON "event_sessions"
  FOR EACH ROW EXECUTE FUNCTION latike_event_child_guard();
CREATE TRIGGER "ticket_types_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ticket_types"
  FOR EACH ROW EXECUTE FUNCTION latike_event_child_guard();

-- Categories (admin editing comes later).
INSERT INTO "categories" ("id", "slug", "name", "sortOrder") VALUES
  (gen_random_uuid()::text, 'music', 'Music', 1),
  (gen_random_uuid()::text, 'arts-culture', 'Arts & culture', 2),
  (gen_random_uuid()::text, 'business', 'Business & conferences', 3),
  (gen_random_uuid()::text, 'workshops', 'Workshops & classes', 4),
  (gen_random_uuid()::text, 'sports', 'Sports', 5),
  (gen_random_uuid()::text, 'faith', 'Faith', 6),
  (gen_random_uuid()::text, 'food-drink', 'Food & drink', 7),
  (gen_random_uuid()::text, 'nightlife', 'Nightlife', 8),
  (gen_random_uuid()::text, 'community', 'Community', 9),
  (gen_random_uuid()::text, 'other', 'Other', 10);
