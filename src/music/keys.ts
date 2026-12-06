import { Interval, intervalFifths } from './pitch';

export function planForKey(iv: Interval, fifths: number): { interval: Interval; fifths: number; respelled: boolean } {
  let steps = iv.steps;
  let f = fifths + intervalFifths(iv);
  let respelled = false;
  while (f > 6) { f -= 12; steps += 1; respelled = true; }
  while (f < -6) { f += 12; steps -= 1; respelled = true; }
  return { interval: { steps, semis: iv.semis }, fifths: f, respelled };
}

// Index = fifths + 7, for fifths -7..7.
const MAJOR = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];

export function keyName(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  const tonic = (mode === 'major' ? MAJOR : MINOR)[fifths + 7];
  return `${tonic ?? '?'} ${mode}`;
}
