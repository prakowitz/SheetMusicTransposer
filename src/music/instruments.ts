import { Interval, addIntervals, subtractIntervals } from './pitch';

export interface Instrument {
  id: string;
  name: string;
  clef: 'treble' | 'bass';
  /** written -> sounding */
  transpose: Interval;
  /** written MIDI */
  range: { low: number; high: number } | null;
  match: RegExp[];
}

// Order matters for name detection: most specific patterns first
// (contrabass clarinet before bass clarinet before clarinet, baritone sax before baritone).
export const INSTRUMENTS: Instrument[] = [
  { id: 'concert', name: 'Concert pitch (C score, piano)', clef: 'treble', transpose: { steps: 0, semis: 0 }, range: null, match: [/^(?!.*(?:bell|glock|xylo|marimba|vib|mallet|perc)).*(?:\bpiano(?:forte)?\b|\bpno\b|\bkeyboards?\b|\borgan\b|\bharpsichord\b|\bc\s+score|concert\s+(?:pitch|score))/i] }, // never a mallet or percussion name
  { id: 'picc', name: 'Piccolo', clef: 'treble', transpose: { steps: 7, semis: 12 }, range: { low: 62, high: 96 }, match: [/^(?!.*\b(trumpet|tpt|trp)\b).*picc/i] },
  { id: 'flute', name: 'Flute', clef: 'treble', transpose: { steps: 0, semis: 0 }, range: { low: 60, high: 93 }, match: [/^(?!.*\b(alto|bass|contra-?\s*bass|contra-?\s*alto)\s*(flute|fl\b)).*(flute|\bfl\b)/i] },
  { id: 'oboe', name: 'Oboe', clef: 'treble', transpose: { steps: 0, semis: 0 }, range: { low: 58, high: 89 }, match: [/oboe|\bob\b/i] },
  { id: 'bsn', name: 'Bassoon', clef: 'bass', transpose: { steps: 0, semis: 0 }, range: { low: 34, high: 72 }, match: [/bassoon|\bbsn\b|fagott/i] },
  { id: 'cbcl', name: 'B♭ Contrabass Clarinet', clef: 'treble', transpose: { steps: -15, semis: -26 }, range: { low: 52, high: 79 }, match: [/contra-?\s*bass\s*cl|\bcbcl\b/i] },
  { id: 'cacl', name: 'E♭ Contra-alto Clarinet', clef: 'treble', transpose: { steps: -12, semis: -21 }, range: { low: 52, high: 79 }, match: [/contra-?\s*alto\s*cl/i] },
  { id: 'acl', name: 'E♭ Alto Clarinet', clef: 'treble', transpose: { steps: -5, semis: -9 }, range: { low: 52, high: 84 }, match: [/alto\s*cl|\ba\.?\s*cl\b/i] },
  { id: 'bcl', name: 'B♭ Bass Clarinet', clef: 'treble', transpose: { steps: -8, semis: -14 }, range: { low: 51, high: 79 }, match: [/bass\s*cl|\bbcl\b|\bb(s\.?|\.)\s*cl\b/i] },
  { id: 'ebcl', name: 'E♭ Clarinet', clef: 'treble', transpose: { steps: 2, semis: 3 }, range: { low: 52, high: 91 }, match: [/(e[♭b]|e-?\s*flat)\s*cl|clarinet\s+in\s+(e[♭b]|e-?\s*flat)|\bebcl\b/i] },
  { id: 'cl', name: 'B♭ Clarinet', clef: 'treble', transpose: { steps: -1, semis: -2 }, range: { low: 52, high: 91 }, match: [/clarinet|\bcl\b|\bclar\b/i] },
  { id: 'bsax', name: 'E♭ Baritone Sax', clef: 'treble', transpose: { steps: -12, semis: -21 }, range: { low: 57, high: 89 }, match: [/bari(tone)?\.?\s*sax|\bbs\b/i] },
  { id: 'tsax', name: 'B♭ Tenor Sax', clef: 'treble', transpose: { steps: -8, semis: -14 }, range: { low: 58, high: 89 }, match: [/tenor\s*sax|\bt\.?\s*sax/i] },
  { id: 'asax', name: 'E♭ Alto Sax', clef: 'treble', transpose: { steps: -5, semis: -9 }, range: { low: 58, high: 89 }, match: [/alto\s*sax|\ba\.?\s*sax/i] },
  { id: 'ssax', name: 'B♭ Soprano Sax', clef: 'treble', transpose: { steps: -1, semis: -2 }, range: { low: 58, high: 89 }, match: [/soprano\s*sax|\bs\.?\s*sax/i] },
  { id: 'cornet', name: 'B♭ Cornet', clef: 'treble', transpose: { steps: -1, semis: -2 }, range: { low: 54, high: 82 }, match: [/cornet/i] },
  { id: 'flug', name: 'B♭ Flugelhorn', clef: 'treble', transpose: { steps: -1, semis: -2 }, range: { low: 54, high: 79 }, match: [/fl[uü]gel|\bflug\b/i] },
  { id: 'tpt', name: 'B♭ Trumpet', clef: 'treble', transpose: { steps: -1, semis: -2 }, range: { low: 54, high: 82 }, match: [/^(?!.*picc).*(trumpet|\btpt\b|\btrp\b)/i] },
  { id: 'mello', name: 'F Mellophone', clef: 'treble', transpose: { steps: -4, semis: -7 }, range: { low: 54, high: 81 }, match: [/mellophone|\bmello\b/i] },
  { id: 'ebhn', name: 'E♭ Horn', clef: 'treble', transpose: { steps: -5, semis: -9 }, range: { low: 54, high: 81 }, match: [/(e[♭b]|e-?\s*flat)\s*(alto\s*)?horn|horn\s+in\s+(e[♭b]|e-?\s*flat)|\b(alto|tenor)\s*horn/i] },
  { id: 'hn', name: 'F Horn', clef: 'treble', transpose: { steps: -4, semis: -7 }, range: { low: 48, high: 81 }, match: [/^(?!.*\b(bari|baritone|tenor|english)\b).*(\bhorn|\bhn\b)/i] },
  { id: 'tbn', name: 'Trombone', clef: 'bass', transpose: { steps: 0, semis: 0 }, range: { low: 40, high: 70 }, match: [/trombone|\btbn\b/i] },
  { id: 'btc', name: 'Baritone T.C. (B♭)', clef: 'treble', transpose: { steps: -8, semis: -14 }, range: { low: 54, high: 82 }, match: [/bari(tone)?\.?\s*(t\.?\s*c|treble)/i] },
  { id: 'euph', name: 'Euphonium / Baritone B.C.', clef: 'bass', transpose: { steps: 0, semis: 0 }, range: { low: 40, high: 70 }, match: [/euphonium|\beuph\b|baritone|\bbari\b/i] },
  { id: 'tuba', name: 'Tuba', clef: 'bass', transpose: { steps: 0, semis: 0 }, range: { low: 28, high: 60 }, match: [/tuba|sousaphone|\bsousa\b/i] },
  { id: 'sbass', name: 'String / Electric Bass', clef: 'bass', transpose: { steps: -7, semis: -12 }, range: { low: 40, high: 67 }, match: [/(string|electric|double|upright)\s*bass|bass\s*guitar|contrabass(?!\s*cl)/i] },
  { id: 'bells', name: 'Bells (Glockenspiel)', clef: 'treble', transpose: { steps: 14, semis: 24 }, range: { low: 55, high: 84 }, match: [/glock|bells/i] },
  { id: 'xylo', name: 'Xylophone', clef: 'treble', transpose: { steps: 7, semis: 12 }, range: { low: 53, high: 96 }, match: [/xylo/i] },
  { id: 'marimba', name: 'Marimba', clef: 'treble', transpose: { steps: 0, semis: 0 }, range: { low: 48, high: 96 }, match: [/marimba/i] },
  { id: 'timp', name: 'Timpani', clef: 'bass', transpose: { steps: 0, semis: 0 }, range: { low: 40, high: 57 }, match: [/timp/i] },
];

export function getInstrument(id: string): Instrument {
  const i = INSTRUMENTS.find(x => x.id === id);
  if (!i) throw new Error('Unknown instrument: ' + id);
  return i;
}

export function partInterval(from: Instrument, to: Instrument, octaveShift: number): Interval {
  return addIntervals(subtractIntervals(from.transpose, to.transpose), { steps: 7 * octaveShift, semis: 12 * octaveShift });
}

// Several instruments share a transposition; prefer the most common one (the original prototype rows).
const FALLBACK_PREFERRED = ['concert', 'picc', 'flute', 'oboe', 'bsn', 'ebcl', 'cl', 'bcl', 'asax', 'tsax', 'bsax', 'hn', 'tbn', 'euph', 'tuba', 'sbass', 'bells', 'xylo'];
const fallbackRank = (i: Instrument): number => {
  const k = FALLBACK_PREFERRED.indexOf(i.id);
  return k < 0 ? FALLBACK_PREFERRED.length : k;
};

const KEY_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACC = '(♭|♯|b|#|-?\\s*flat|-?\\s*sharp)?';
const IN_KEY = new RegExp(`\\bin\\s+([a-g])${ACC}(?![a-z])`, 'i');
const LEAD_KEY = new RegExp(`^\\s*([a-g])${ACC}\\s+\\S`, 'i');
const mod12 = (n: number) => ((n % 12) + 12) % 12;

/**
 * The key a part name states, as a pitch class: "Trumpet in C", "Clarinet in A", "Bb Clarinet", "F Horn".
 * A bare "B" is read as B♭ (the German name, as in "Klarinette in B"). Null when the name names no key.
 */
export function nameKey(name: string): number | null {
  const m = name.match(IN_KEY) ?? name.match(LEAD_KEY);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const acc = (m[2] ?? '').toLowerCase().replace(/[-\s]/g, '');
  if (letter === 'B' && !acc) return 10;
  const shift = acc === '♭' || acc === 'b' || acc === 'flat' ? -1 : acc === '♯' || acc === '#' || acc === 'sharp' ? 1 : 0;
  return mod12(KEY_PC[letter] + shift);
}

/** The key an instrument is "in": where its written C sounds (B♭ for trumpet, F for horn, C for flute). */
export const instrumentKey = (i: Instrument): number => mod12(i.transpose.semis);

const sameInterval = (a: Interval, b: Interval) => a.steps === b.steps && a.semis === b.semis;

function byTranspose(transpose: Interval): Instrument | null {
  const same = INSTRUMENTS.filter(i => sameInterval(i.transpose, transpose));
  return same.sort((a, b) => fallbackRank(a) - fallbackRank(b))[0] ?? null;
}

/**
 * Best guess at what a part is written for, from its name and its <transpose> (written → sounding).
 * The file's own transposition wins: a name match counts only if it agrees. A key named in the
 * part name ("Trumpet in C") that is not the matched instrument's key means we can't tell.
 * `mismatch` is true when the name and the transposition point different ways.
 */
export function detectInstrumentWithReason(name: string, transpose: Interval | null): { instrument: Instrument | null; mismatch: boolean } {
  const key = nameKey(name);
  let byName = INSTRUMENTS.find(i => i.match.some(re => re.test(name))) ?? null;
  if (byName && key !== null && key !== instrumentKey(byName)) byName = null;
  if (!transpose) return { instrument: byName, mismatch: false };
  const mismatch = (byName !== null && !sameInterval(byName.transpose, transpose))
    || (key !== null && key !== mod12(transpose.semis));
  if (byName && !mismatch) return { instrument: byName, mismatch };
  return { instrument: byTranspose(transpose), mismatch };
}

export function detectInstrument(name: string, transpose: Interval | null): Instrument | null {
  return detectInstrumentWithReason(name, transpose).instrument;
}
