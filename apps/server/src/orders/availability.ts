import { Prisma } from '@prisma/client';

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Tickets left per ticket type on one date: capacity minus everything that
 * holds stock there — confirmed orders, orders waiting for the organizer's
 * approval, and orders waiting for payment whose hold hasn't run out. Expired
 * holds stop counting at once, whether or not the expiry job has run yet.
 */
export async function remainingOnDate(
  db: Db,
  sessionId: string,
  ticketTypeIds: readonly string[],
): Promise<Map<string, number>> {
  if (ticketTypeIds.length === 0) return new Map();
  const rows = await db.$queryRaw<Array<{ id: string; remaining: number }>>`
    SELECT tt."id",
           (tt."capacity" - COALESCE(SUM(oi."quantity") FILTER (
             WHERE o."status" IN ('CONFIRMED', 'PENDING_APPROVAL')
                OR (o."status" = 'PENDING_PAYMENT' AND o."holdExpiresAt" > clock_timestamp())
           ), 0))::int AS "remaining"
    FROM "ticket_types" tt
    LEFT JOIN "order_items" oi ON oi."ticketTypeId" = tt."id"
    LEFT JOIN "orders" o ON o."id" = oi."orderId" AND o."sessionId" = ${sessionId}
    WHERE tt."id" IN (${Prisma.join([...ticketTypeIds])})
    GROUP BY tt."id", tt."capacity"`;
  return new Map(rows.map((r) => [r.id, Math.max(0, r.remaining)]));
}

/**
 * Locks the ticket type rows (§4.2) so concurrent checkouts for the same
 * tickets wait their turn and then count again. Sorted to avoid deadlocks.
 */
export async function lockTicketTypes(db: Db, ticketTypeIds: readonly string[]): Promise<void> {
  const ids = [...new Set(ticketTypeIds)].sort();
  if (ids.length === 0) return;
  await db.$queryRaw`SELECT "id" FROM "ticket_types" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
}
