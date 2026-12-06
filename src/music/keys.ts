import { Interval, intervalFifths } from './pitch';

export function planForKey(iv: Interval, fifths: number): { interval: Interval; fifths: number; respelled: boolean } {
  let steps = iv.steps;
  let f = fifths + intervalFifths(iv);
  let respelled = false;
  while (f > 6) { f -= 12; steps += 1; respelled = true; }
  while (f < -6) { f += 12; steps -= 1; respelled = true; }
  return { interval: { steps, semis: iv.semis }, fifths: f, respelled };
}

const STEPS = 'CDEFGAB';
const SYM: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** "B♭ major", "G minor"; also names theoretical keys past 7 sharps or flats (e.g. D♯ major). */
export function keyName(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  const f = mode === 'minor' ? fifths + 3 : fifths; // a minor key's tonic is its relative major's 6th
  return `${STEPS[mod(4 * f, 7)]}${SYM[Math.floor((f + 1) / 7)] ?? '?'} ${mode}`;
}
