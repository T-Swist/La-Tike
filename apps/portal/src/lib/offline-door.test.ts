import { describe, expect, it } from 'vitest';
import type { RosterEntry } from '@latike/types';
import { formatTicketCode, generateTicketCode } from '@latike/utils';
import { checkLocally, indexRoster, searchLocally, sha256Hex } from './offline-door';

const entry = (over: Partial<RosterEntry>): RosterEntry => ({
  ticketId: 't1',
  code: generateTicketCode(),
  holderName: 'Musu Kollie',
  ticketTypeName: 'RSVP',
  status: 'VALID',
  tokenHash: 'h1',
  collect: null,
  ...over,
});

const valid = entry({});
const used = entry({ ticketId: 't2', tokenHash: 'h2', status: 'CHECKED_IN', holderName: 'Jallah' });
const voided = entry({ ticketId: 't3', tokenHash: 'h3', status: 'VOID' });
const cash = entry({
  ticketId: 't4',
  tokenHash: 'h4',
  collect: { amountMinor: 3000, currency: 'USD' },
});
const index = indexRoster({
  sessionId: 's1',
  downloadedAt: '2026-12-06T18:00:00.000Z',
  entries: [valid, used, voided, cash],
});

describe('checking a ticket on the phone', () => {
  it('lets a valid ticket in and says it was checked offline', () => {
    const { outcome, entry: hit } = checkLocally(index, {}, { tokenHash: 'h1' });
    expect(outcome).toMatchObject({ result: 'ACCEPTED', offline: true, collect: null });
    expect(outcome.ticket?.holderName).toBe('Musu Kollie');
    expect(hit?.ticketId).toBe('t1');
  });

  it('refuses a ticket used before, here or at the last download', () => {
    const here = checkLocally(index, { t1: '2026-12-06T19:05:00.000Z' }, { tokenHash: 'h1' });
    expect(here.outcome).toMatchObject({
      result: 'ALREADY_USED',
      usedAt: '2026-12-06T19:05:00.000Z',
    });
    expect(checkLocally(index, {}, { ticketId: 't2' }).outcome.result).toBe('ALREADY_USED');
    expect(checkLocally(index, {}, { ticketId: 't3' }).outcome.result).toBe('VOID');
  });

  it('says how much cash to collect for pay-at-the-door tickets', () => {
    const { outcome } = checkLocally(index, {}, { tokenHash: 'h4' });
    expect(outcome.collect).toEqual({ amountMinor: 3000, currency: 'USD' });
    expect(outcome.message).toBe(
      'Valid ticket. Collect US$30.00 for this booking, then let them in.',
    );
  });

  it('finds typed codes however they are typed, and refuses unknown ones', () => {
    const typed = formatTicketCode(valid.code).toLowerCase().replace('-', ' ');
    expect(checkLocally(index, {}, { code: typed }).entry?.ticketId).toBe('t1');
    const unknown = checkLocally(index, {}, { tokenHash: 'nope' });
    expect(unknown).toMatchObject({ entry: null, outcome: { result: 'NOT_FOUND' } });
    expect(unknown.outcome.message).toMatch(/Not on this phone's ticket list/);
    // A wrong check symbol never matches, even if the rest is right.
    const last = valid.code.at(-1) === '0' ? '1' : '0';
    expect(checkLocally(index, {}, { code: valid.code.slice(0, -1) + last }).entry).toBeNull();
  });

  it('searches names and codes, showing check-ins made on the phone', () => {
    expect(searchLocally(index, {}, 'jall').map((h) => h.id)).toEqual(['t2']);
    expect(searchLocally(index, { t1: 'x' }, valid.code.slice(0, 5))[0]).toMatchObject({
      id: 't1',
      status: 'CHECKED_IN',
    });
    expect(searchLocally(index, {}, 'm')).toEqual([]);
  });

  it('hashes like the server (SHA-256, hex)', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
