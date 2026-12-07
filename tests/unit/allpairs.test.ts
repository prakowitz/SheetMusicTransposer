import { test, expect } from 'vitest';
import { INSTRUMENTS } from '../../src/music/instruments';
import { transposePart } from '../../src/musicxml/transpose';
import { writtenNotes } from '../../src/musicxml/range';
import { I, chromaticScalePart } from './helpers';

test.each(INSTRUMENTS.flatMap(a => INSTRUMENTS.map(b => [a.id, b.id])))('%s → %s keeps concert pitch in all keys', (a, b) => {
  for (let k = -7; k <= 7; k++) {
    const doc = chromaticScalePart(k, I(a));
    const out = transposePart(doc, { from: I(a), to: I(b), octaveShift: 0 }).doc;
    const src = writtenNotes(doc).map(n => n.midi + I(a).transpose.semis);
    const dst = writtenNotes(out).map(n => n.midi + I(b).transpose.semis);
    expect(dst).toEqual(src);
    expect(Math.abs(Number(out.querySelector('fifths')!.textContent))).toBeLessThanOrEqual(6);
  }
});
