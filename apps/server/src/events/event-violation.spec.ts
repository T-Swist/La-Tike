import { eventViolation } from './event-violation';

describe('eventViolation', () => {
  it('finds the token in the message, in meta, or on a nested cause', () => {
    expect(eventViolation(new Error('EVENT_INCOMPLETE: event abc needs a session'))).toBe(
      'EVENT_INCOMPLETE',
    );
    expect(
      eventViolation(
        Object.assign(new Error('db error'), { meta: { message: 'EVENT_ENDED: event x' } }),
      ),
    ).toBe('EVENT_ENDED');
    const inner = new Error('ERROR: EVENT_CURRENCY_LOCKED: event y is PUBLISHED');
    expect(
      eventViolation(new Error('outer', { cause: new Error('middle', { cause: inner }) })),
    ).toBe('EVENT_CURRENCY_LOCKED');
  });

  it('ignores tokens glued to other words and non-errors', () => {
    expect(eventViolation(new Error('MY_EVENT_ENDED_FLAG'))).toBeNull();
    expect(eventViolation('EVENT_ENDED')).toBeNull();
    expect(eventViolation(new Error('unique constraint failed'))).toBeNull();
  });

  it('stops on cycles', () => {
    const a = new Error('a') as Error & { cause?: unknown };
    a.cause = a;
    expect(eventViolation(a)).toBeNull();
  });
});
