-- Fix for latike_event_child_guard (migration "catalog"): PL/pgSQL does not
-- short-circuit AND, so on event_sessions rows it read NEW."sessionId", a
-- column only ticket_types has, and every session write failed. The
-- ticket-type check is now nested so it only runs for ticket_types.
CREATE OR REPLACE FUNCTION latike_event_child_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM latike_assert_event_open(OLD."eventId"); END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

  PERFORM latike_assert_event_open(NEW."eventId");
  IF TG_TABLE_NAME = 'ticket_types' THEN
    IF NEW."sessionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "event_sessions" WHERE "id" = NEW."sessionId" AND "eventId" = NEW."eventId"
    ) THEN
      RAISE EXCEPTION 'TICKET_TYPE_SESSION_MISMATCH: session % is not part of event %', NEW."sessionId", NEW."eventId";
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
