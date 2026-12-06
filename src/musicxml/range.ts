import { Instrument } from '../music/instruments';
import { Pitch, midi, pitchName } from '../music/pitch';

const STEPS = 'CDEFGAB';

const kidText = (el: Element, tag: string): string =>
  (Array.from(el.children).find(c => c.nodeName === tag)?.textContent ?? '').trim();

/** Every pitched note as written: measure number, MIDI and name. */
export function writtenNotes(part: Document): { measure: string; midi: number; name: string }[] {
  const out: { measure: string; midi: number; name: string }[] = [];
  for (const m of Array.from(part.querySelectorAll('measure'))) {
    for (const n of Array.from(m.children).filter(c => c.nodeName === 'note')) {
      const p = Array.from(n.children).find(c => c.nodeName === 'pitch');
      if (!p) continue;
      const pitch: Pitch = {
        step: STEPS.indexOf(kidText(p, 'step')),
        alter: Number(kidText(p, 'alter') || 0),
        octave: Number(kidText(p, 'octave')),
      };
      out.push({ measure: m.getAttribute('number') ?? '', midi: midi(pitch), name: pitchName(pitch) });
    }
  }
  return out;
}

export function outOfRange(part: Document, inst: Instrument): { measure: string; name: string; high: boolean }[] {
  const r = inst.range;
  if (!r) return [];
  return writtenNotes(part)
    .filter(n => n.midi < r.low || n.midi > r.high)
    .map(n => ({ measure: n.measure, name: n.name, high: n.midi > r.high }));
}

/** Octave shift (0, -1, 1, -2, 2 in that order of preference) that puts the most notes in range. */
export function bestOctaveShift(source: Document, from: Instrument, to: Instrument): number {
  const r = to.range;
  if (!r) return 0;
  const ms = writtenNotes(source).map(n => n.midi);
  if (!ms.length) return 0;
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
