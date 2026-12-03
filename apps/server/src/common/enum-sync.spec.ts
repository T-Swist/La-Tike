import {
  CheckInMethod as DbCheckInMethod,
  CheckInResult as DbCheckInResult,
  Currency as DbCurrency,
  EventStatus as DbEventStatus,
  OrganizerModule as DbOrganizerModule,
  OrganizerStatus as DbOrganizerStatus,
  OrderStatus as DbOrderStatus,
  PaymentState as DbPaymentState,
  TicketStatus as DbTicketStatus,
  PlatformRole as DbPlatformRole,
} from '@prisma/client';
import {
  CheckInMethod,
  CheckInResult,
  Currency,
  EventStatus,
  OrderStatus,
  OrganizerModule,
  OrganizerStatus,
  PaymentState,
  PlatformRole,
  TicketStatus,
} from '@latike/types';

// The database enums and the shared enums the frontends use must list the
// same values, or the sidebar and the guards would disagree with the data.
describe('Prisma enums match @latike/types', () => {
  it('PlatformRole', () => {
    expect(Object.values(DbPlatformRole).sort()).toEqual(Object.values(PlatformRole).sort());
  });

  it('OrganizerModule', () => {
    expect(Object.values(DbOrganizerModule).sort()).toEqual(Object.values(OrganizerModule).sort());
  });

  it.each([
    ['Currency', DbCurrency, Currency],
    ['OrganizerStatus', DbOrganizerStatus, OrganizerStatus],
    ['EventStatus', DbEventStatus, EventStatus],
    ['OrderStatus', DbOrderStatus, OrderStatus],
    ['PaymentState', DbPaymentState, PaymentState],
    ['TicketStatus', DbTicketStatus, TicketStatus],
    ['CheckInMethod', DbCheckInMethod, CheckInMethod],
    ['CheckInResult', DbCheckInResult, CheckInResult],
  ])('%s', (_name, db, shared) => {
    expect(Object.values(db).sort()).toEqual(Object.values(shared).sort());
  });
});
