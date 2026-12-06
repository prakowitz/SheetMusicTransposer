export interface Pitch { step: number; alter: number; octave: number }
export interface Interval { steps: number; semis: number }

const NAT = [0, 2, 4, 5, 7, 9, 11];
const LETTERS = 'CDEFGAB';
const SYM: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const mod = (a: number, n: number) => ((a % n) + n) % n;

export const midi = (p: Pitch): number => 12 * (p.octave + 1) + NAT[p.step] + p.alter;

/** Letter arithmetic: move by interval.steps letters and interval.semis semitones. */
export function addInterval(p: Pitch, iv: Interval): Pitch {
  const L = p.step + 7 * p.octave + iv.steps;
  const step = mod(L, 7);
  const octave = Math.floor(L / 7);
  const alter = midi(p) + iv.semis - (12 * (octave + 1) + NAT[step]);
  return { step, alter, octave };
}

/** The alter the key signature gives to this letter (step 0-6 = C-B). */
export function keyAlter(step: number, fifths: number): number {
  const sharpIdx = [3, 0, 4, 1, 5, 2, 6].indexOf(step);
  const flatIdx = [6, 2, 5, 1, 4, 0, 3].indexOf(step);
  if (fifths > 0 && sharpIdx < fifths) return 1;
  if (fifths < 0 && flatIdx < -fifths) return -1;
  return 0;
}

/** Spell a MIDI number: the key's own spelling first, then flats if fifths < 0, otherwise sharps. */
export function spellMidi(m: number, keyFifths: number): Pitch {
  const pc = mod(m, 12);
  const prefer = keyFifths < 0 ? -1 : 1;
  for (const a of [null, 0, prefer, -prefer]) {
    for (let step = 0; step < 7; step++) {
      const alter = a === null ? keyAlter(step, keyFifths) : a;
      if (mod(NAT[step] + alter, 12) === pc) {
        return { step, alter, octave: Math.floor((m - NAT[step] - alter) / 12) - 1 };
      }
    }
  }
  throw new Error('unreachable');
}

export function transposePitch(p: Pitch, iv: Interval, keyFifths: number): Pitch {
  const r = addInterval(p, iv);
  return Math.abs(r.alter) > 2 ? spellMidi(midi(p) + iv.semis, keyFifths) : r;
}

export const intervalFifths = (iv: Interval): number => 7 * iv.semis - 12 * iv.steps;
export const addIntervals = (a: Interval, b: Interval): Interval => ({ steps: a.steps + b.steps, semis: a.semis + b.semis });
export const subtractIntervals = (a: Interval, b: Interval): Interval => ({ steps: a.steps - b.steps, semis: a.semis - b.semis });

const ordinal = (k: number): string => {
  const t = k % 100;
  if (t >= 11 && t <= 13) return k + 'th';
  return k + (['th', 'st', 'nd', 'rd'][k % 10] ?? 'th');
};

export function describeInterval(iv: Interval): { text: string; direction: 'up' | 'down' | 'none' } {
  if (iv.steps === 0 && iv.semis === 0) return { text: 'the same pitch', direction: 'none' };
  const sign = iv.steps !== 0 ? Math.sign(iv.steps) : Math.sign(iv.semis);
  const s = Math.abs(iv.steps);
  const m = iv.semis * sign;
  const oct = Math.floor(s / 7);
  const ss = s % 7;
  const rest = m - 12 * oct;
  const perfect = [0, 3, 4].includes(ss);
  const d = rest - [0, 2, 4, 5, 7, 9, 11][ss];
  const q = perfect
    ? ({ 0: 'perfect', 1: 'augmented', [-1]: 'diminished' } as Record<number, string>)[d]
    : ({ 0: 'major', [-1]: 'minor', 1: 'augmented', [-2]: 'diminished' } as Record<number, string>)[d];
  const octText = oct === 1 ? 'an octave' : `${oct} octaves`;
  let text: string;
  if (ss === 0 && rest === 0) text = octText;
  else {
    const quality = q ?? (d > 0 ? 'augmented' : 'diminished');
    const simple = `${/^[aeiou]/.test(quality) ? 'an' : 'a'} ${quality} ${ordinal(ss + 1)}`;
    text = oct ? `${octText} and ${simple}` : simple;
  }
  return { text, direction: sign > 0 ? 'up' : 'down' };
}

export function pitchName(p: Pitch): string {
  return LETTERS[p.step] + (SYM[p.alter] ?? '') + p.octave;
}

export function parsePitch(s: string): Pitch | null {
  const m = /^([A-Ga-g])(##|x|𝄪|#|♯|bb|𝄫|b|♭|n|♮)?(-?\d)?$/.exec(s.trim());
  if (!m) return null;
  const alter = ({ '##': 2, x: 2, '𝄪': 2, '#': 1, '♯': 1, bb: -2, '𝄫': -2, b: -1, '♭': -1 } as Record<string, number>)[m[2] ?? ''] ?? 0;
  return { step: LETTERS.indexOf(m[1].toUpperCase()), alter, octave: m[3] === undefined ? 4 : Number(m[3]) };
}
