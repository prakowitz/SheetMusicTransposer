import { Interval, intervalFifths } from './pitch';

export function planForKey(iv: Interval, fifths: number): { interval: Interval; fifths: number; respelled: boolean } {
  let steps = iv.steps;
  let f = fifths + intervalFifths(iv);
  let respelled = false;
  while (f > 6) { f -= 12; steps += 1; respelled = true; }
  while (f < -6) { f += 12; steps -= 1; respelled = true; }
  return { interval: { steps, semis: iv.semis }, fifths: f, respelled };
}

/** The same key spelled the other way round at exactly 6 sharps or flats (F♯ ↔ G♭); same sounding pitch. Null elsewhere. */
export function sixAlternative(plan: { interval: Interval; fifths: number }): { interval: Interval; fifths: number; respelled: true } | null {
  if (Math.abs(plan.fifths) !== 6) return null;
  const up = plan.fifths > 0;
  return { interval: { steps: plan.interval.steps + (up ? 1 : -1), semis: plan.interval.semis }, fifths: up ? -6 : 6, respelled: true };
}

const STEPS = 'CDEFGAB';
const SYM: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** "B♭ major", "G minor"; also names theoretical keys past 7 sharps or flats (e.g. D♯ major). */
export function keyName(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  const f = mode === 'minor' ? fifths + 3 : fifths; // a minor key's tonic is its relative major's 6th
  return `${STEPS[mod(4 * f, 7)]}${SYM[Math.floor((f + 1) / 7)] ?? '?'} ${mode}`;
}

/** "6 sharps", "1 flat": a key signature described without naming its key. */
export function keyCount(fifths: number): string {
  if (fifths === 0) return 'no sharps or flats';
  const n = Math.abs(fifths);
  return `${n} ${fifths > 0 ? 'sharp' : 'flat'}${n === 1 ? '' : 's'}`;
}
