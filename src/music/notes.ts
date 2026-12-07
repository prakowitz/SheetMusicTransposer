import { Interval, Pitch, describeInterval, keyAlter, midi, parsePitch, transposePitch } from './pitch';
import { planForKey } from './keys';
import { Instrument } from './instruments';

const LETTERS = 'CDEFGAB';
const ASCII: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };

/**
 * Read typed note names ("D4 Eb F# c5"), separated by spaces, commas or bars.
 * A note without an octave takes the octave of the note before it (4 at the start).
 */
export function parseNotes(text: string): { notes: Pitch[]; bad: string[] } {
  const notes: Pitch[] = [];
  const bad: string[] = [];
  let octave = 4;
  for (const tok of text.trim().split(/[\s,|]+/).filter(Boolean)) {
    const p = parsePitch(tok);
    if (!p) { bad.push(tok); continue; }
    if (/-?\d$/.test(tok)) octave = p.octave;
    notes.push({ ...p, octave });
  }
  return { notes, bad };
}

/** Plain-keyboard name, e.g. "Eb4", as typed into the notes box. */
export const asciiName = (p: Pitch): string => LETTERS[p.step] + (ASCII[p.alter] ?? '') + p.octave;

/** Move written notes by an interval; the key signature moves too and is respelled past six sharps or flats. */
export function transposeNotes(notes: Pitch[], iv: Interval, keyFifths: number): { notes: Pitch[]; fifths: number; respelled: boolean } {
  const plan = planForKey(iv, keyFifths);
  return { notes: notes.map(n => transposePitch(n, plan.interval, plan.fifths)), fifths: plan.fifths, respelled: plan.respelled };
}

export const inRange = (p: Pitch, inst: Instrument): boolean =>
  !inst.range || (midi(p) >= inst.range.low && midi(p) <= inst.range.high);

/** Octave shift (0, -1, 1, -2, 2 in that order of preference) that puts the most written notes (MIDI) in range. */
export function bestShiftForMidi(ms: number[], from: Instrument, to: Instrument): number {
  const r = to.range;
  if (!r || !ms.length) return 0;
  const base = from.transpose.semis - to.transpose.semis;
  let best = 0;
  let bestCount = -1;
  for (const shift of [0, -1, 1, -2, 2]) {
    const count = ms.filter(m => {
      const t = m + base + 12 * shift;
      return t >= r.low && t <= r.high;
    }).length;
    if (count > bestCount) { best = shift; bestCount = count; }
  }
  return best;
}

/** How the instrument sounds against its written note, e.g. "a major 2nd lower". */
export function soundsText(inst: Instrument): string {
  const d = describeInterval(inst.transpose);
  return d.direction === 'none' ? 'as written' : `${d.text} ${d.direction === 'up' ? 'higher' : 'lower'}`;
}

/**
 * The accidental to draw on each note of one staff row (alter, or null for none), reading the row as
 * one measure: a note off the key signature always shows its accidental, and a note back on the key
 * shows one (e.g. a natural) when the same letter appeared earlier in the row with another accidental.
 */
export function rowAccidentals(notes: Pitch[], fifths: number): (number | null)[] {
  const seen = new Map<number, Set<number>>(); // step → alters used so far in the row
  return notes.map(n => {
    const key = keyAlter(n.step, fifths);
    const before = seen.get(n.step) ?? new Set<number>();
    const show = n.alter !== key || [...before].some(a => a !== n.alter);
    before.add(n.alter);
    seen.set(n.step, before);
    return show ? n.alter : null;
  });
}
