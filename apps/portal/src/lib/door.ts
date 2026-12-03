import type { CheckInResult, ScanOutcome } from '@latike/types';

export type Tone = 'go' | 'collect' | 'stop';

/** Green: let them in. Amber: let them in after taking cash. Red: don't. */
export function toneOf(outcome: Pick<ScanOutcome, 'result' | 'collect'>): Tone {
  if (outcome.result !== 'ACCEPTED') return 'stop';
  return outcome.collect ? 'collect' : 'go';
}

export const RESULT_TITLES: Record<Exclude<CheckInResult, 'UNDONE'>, string> = {
  ACCEPTED: 'Let them in',
  ALREADY_USED: 'Already used',
  VOID: 'Cancelled ticket',
  WRONG_DATE: 'Wrong date',
  NOT_FOUND: 'Not found',
};

/** A short buzz for "in", a long one for anything staff must look at. Phones only; ignored elsewhere. */
export function vibrateFor(tone: Tone): void {
  try {
    navigator.vibrate?.(tone === 'go' ? 80 : [200, 100, 200]);
  } catch {
    // No vibration on this device.
  }
}

/**
 * A camera sees the same QR many times a second. Repeats of the last code
 * within this window are ignored, so one ticket isn't scanned five times
 * (the second scan would wrongly show "Already used").
 */
export const REPEAT_WINDOW_MS = 4000;

export function isRepeat(
  last: { token: string; at: number } | null,
  token: string,
  now: number,
): boolean {
  return !!last && last.token === token && now - last.at < REPEAT_WINDOW_MS;
}
