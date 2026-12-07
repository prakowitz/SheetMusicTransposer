import { Instrument } from '../music/instruments';
import { Pitch, midi, pitchName } from '../music/pitch';
import { bestShiftForMidi } from '../music/notes';

const STEPS = 'CDEFGAB';

const kidText = (el: Element, tag: string): string =>
  (Array.from(el.children).find(c => c.nodeName === tag)?.textContent ?? '').trim();

/** Every pitched <note> with its measure number and written pitch. */
function pitchedNotes(part: Document): { note: Element; measure: string; pitch: Pitch }[] {
  const out: { note: Element; measure: string; pitch: Pitch }[] = [];
  for (const m of Array.from(part.querySelectorAll('measure'))) {
    for (const n of Array.from(m.children).filter(c => c.nodeName === 'note')) {
      const p = Array.from(n.children).find(c => c.nodeName === 'pitch');
      if (!p) continue;
      const pitch: Pitch = {
        step: STEPS.indexOf(kidText(p, 'step')),
        alter: Number(kidText(p, 'alter') || 0),
        octave: Number(kidText(p, 'octave')),
      };
      out.push({ note: n, measure: m.getAttribute('number') ?? '', pitch });
    }
  }
  return out;
}

/** Every pitched note as written: measure number, MIDI and name. */
export function writtenNotes(part: Document): { measure: string; midi: number; name: string }[] {
  return pitchedNotes(part).map(n => ({ measure: n.measure, midi: midi(n.pitch), name: pitchName(n.pitch) }));
}

const outside = (m: number, r: { low: number; high: number }) => m < r.low || m > r.high;

/** The colour out-of-range notes are drawn in, in the preview only. */
export const RANGE_COLOR = '#C4122F';

/** A copy of the part, for the preview, with each out-of-range note coloured. Downloads and print use the unmarked part. */
export function markOutOfRange(part: Document, inst: Instrument): Document {
  const copy = part.cloneNode(true) as Document;
  const r = inst.range;
  if (!r) return copy;
  for (const n of pitchedNotes(copy)) {
    if (!outside(midi(n.pitch), r)) continue;
    n.note.setAttribute('color', RANGE_COLOR);
    Array.from(n.note.children).find(c => c.nodeName === 'notehead')?.setAttribute('color', RANGE_COLOR);
  }
  return copy;
}

export function outOfRange(part: Document, inst: Instrument): { measure: string; name: string; high: boolean }[] {
  const r = inst.range;
  if (!r) return [];
  return writtenNotes(part)
    .filter(n => outside(n.midi, r))
    .map(n => ({ measure: n.measure, name: n.name, high: n.midi > r.high }));
}

/** Octave shift (0, -1, 1, -2, 2 in that order of preference) that puts the most notes in range. */
export function bestOctaveShift(source: Document, from: Instrument, to: Instrument): number {
  return bestShiftForMidi(writtenNotes(source).map(n => n.midi), from, to);
}

export function summarizeRange(list: { measure: string; name: string; high: boolean }[], inst: Instrument): string {
  if (!list.length) return '';
  const highs = list.filter(x => x.high).length;
  const where = highs === list.length ? 'above' : highs === 0 ? 'below' : 'outside';
  const measures = Array.from(new Set(list.map(x => x.measure)));
  const ms = measures.length === 1
    ? measures[0]
    : measures.slice(0, -1).join(', ') + ' and ' + measures[measures.length - 1];
  const subject = list.length === 1 ? '1 note is' : `${list.length} notes are`;
  return `${subject} ${where} the usual ${inst.name} range (about), in measure${measures.length === 1 ? '' : 's'} ${ms}.`;
}
