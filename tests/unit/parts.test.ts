import { test, expect } from 'vitest';
import fs from 'node:fs';
import { loadMusicXml } from '../../src/musicxml/load';
import { listParts, extractPart, staffCount, keepStaff } from '../../src/musicxml/parts';

const load = async (f: string) => {
  const b = fs.readFileSync(new URL('../fixtures/' + f, import.meta.url));
  return loadMusicXml(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

test('lists parts with detection', async () => {
  const p = listParts(await load('band-score.musicxml'));
  expect(p.map(x => x.detected?.id ?? null)).toEqual(['flute', 'cl', 'asax', null]);
  expect(p[1].transpose).toBeNull();
  expect(p[2].transpose).toEqual({ steps: -5, semis: -9 });
  expect(p[3].pitched).toBe(false);
  expect(p[0].pitched).toBe(true);
});
test('trumpet part', async () => {
  const [p] = listParts(await load('trumpet-ode.musicxml'));
  expect(p).toMatchObject({ id: 'P1', name: 'Trumpet in B♭', transpose: { steps: -1, semis: -2 } });
  expect(p.detected?.id).toBe('tpt');
});
test('extractPart keeps one part', async () => {
  const d = extractPart(await load('band-score.musicxml'), 'P3');
  expect(d.documentElement.nodeName).toBe('score-partwise');
  expect(d.querySelectorAll('part').length).toBe(1);
  expect(d.querySelector('part')!.getAttribute('id')).toBe('P3');
  expect(d.querySelectorAll('score-part').length).toBe(1);
  expect(d.querySelector('movement-title, work-title')).not.toBeNull();
  expect(d.querySelector('identification')).not.toBeNull();
  expect(d.querySelector('defaults')).not.toBeNull();
});
test('extractPart unknown id throws', async () => {
  const doc = await load('band-score.musicxml');
  expect(() => extractPart(doc, 'nope')).toThrow();
});
test('a name that disagrees with the transposition is flagged', async () => {
  const doc = await load('trumpet-ode.musicxml');
  doc.querySelector('part-name')!.textContent = 'Alto Saxophone';
  const [p] = listParts(doc);
  expect(p.detected?.id).toBe('cl'); // the file's B♭ transposition wins
  expect(p.mismatch).toBe(true);
  const [ok] = listParts(await load('trumpet-ode.musicxml'));
  expect(ok.mismatch).toBe(false);
});

import { scoreTitle } from '../../src/musicxml/parts';
const score = (head: string) => new DOMParser().parseFromString(`<score-partwise version="4.0">${head}<part-list/></score-partwise>`, 'application/xml');
test('scoreTitle: work title, then movement title, then the title credit, then the first credit words', () => {
  expect(scoreTitle(score('<work><work-title> Ode </work-title></work><movement-title>Mvt</movement-title>'))).toBe('Ode');
  expect(scoreTitle(score('<movement-title>Mvt</movement-title>'))).toBe('Mvt');
  expect(scoreTitle(score('<credit page="1"><credit-type>composer</credit-type><credit-words>L. van Beethoven</credit-words></credit>'
    + '<credit page="1"><credit-type>title</credit-type><credit-words>Ode to Joy</credit-words></credit>'))).toBe('Ode to Joy');
  expect(scoreTitle(score('<credit page="1"><credit-words>March of the Toys</credit-words></credit><credit page="1"><credit-words>Victor Herbert</credit-words></credit>'))).toBe('March of the Toys');
  expect(scoreTitle(score('<credit page="1"><credit-type>composer</credit-type><credit-words>Anon.</credit-words></credit>'))).toBe('');
  expect(scoreTitle(score(''))).toBe('');
});

test('scoreTitle joins a title credit that is split into several pieces', () => {
  expect(scoreTitle(score('<credit page="1"><credit-type>title</credit-type><credit-words>Sonate No. 14, </credit-words><credit-words>Moonlight</credit-words></credit>'))).toBe('Sonate No. 14, Moonlight');
  expect(scoreTitle(score('<credit page="1"><credit-words>Two </credit-words><credit-words> parts</credit-words></credit>'))).toBe('Two parts');
  expect(scoreTitle(score('<work><work-title>Ode</work-title></work><credit><credit-words>A</credit-words><credit-words>B</credit-words></credit>'))).toBe('Ode');
});

const kid = (e: Element, tag: string) => Array.from(e.children).find(c => c.nodeName === tag);
const num = (e: Element, tag: string) => Number(kid(e, tag)?.textContent ?? 0);

/** Per measure: each pitched note as "pitch@onset", and the measure's length (time cursor at the end). */
function timeline(doc: Document, staff?: number) {
  return Array.from(doc.querySelectorAll('measure')).map(m => {
    let t = 0, last = 0, maxT = 0;
    const out: string[] = [];
    for (const c of Array.from(m.children)) {
      if (c.nodeName === 'backup') t -= num(c, 'duration');
      else if (c.nodeName === 'forward') t += num(c, 'duration');
      else if (c.nodeName === 'note') {
        const chord = !!kid(c, 'chord'), grace = !!kid(c, 'grace');
        const at = chord ? last : t;
        if (!chord) last = t;
        const p = kid(c, 'pitch');
        const st = num(c, 'staff') || 1;
        if (p && (staff === undefined || st === staff)) {
          out.push(`${kid(p, 'step')!.textContent}${kid(p, 'octave')!.textContent}@${at}`);
        }
        if (!chord && !grace) t += num(c, 'duration');
      }
      maxT = Math.max(maxT, t);
    }
    return { notes: out, end: t, maxT };
  });
}

test('staffCount reads <staves>, defaulting to 1', async () => {
  expect(staffCount(await load('piano-two-staves.musicxml'))).toBe(2);
  expect(staffCount(await load('trumpet-ode.musicxml'))).toBe(1);
});

for (const staff of [1, 2]) {
  test(`keepStaff(${staff}) keeps one staff with the same timing`, async () => {
    const src = await load('piano-two-staves.musicxml');
    const before = new XMLSerializer().serializeToString(src);
    const out = keepStaff(src, staff);
    expect(new XMLSerializer().serializeToString(src)).toBe(before); // source untouched
    expect(out).not.toBe(src);
    expect(staffCount(out)).toBe(1);
    expect(out.querySelector('staves')).toBeNull();
    expect(out.querySelector('part-symbol')).toBeNull();
    expect(out.querySelector('note > staff, direction > staff, forward > staff')).toBeNull();
    const clefs = Array.from(out.querySelectorAll('clef'));
    expect(clefs).toHaveLength(1);
    expect(clefs[0].hasAttribute('number')).toBe(false);
    expect(clefs[0].querySelector('sign')!.textContent).toBe(staff === 1 ? 'G' : 'F');
    expect(out.querySelectorAll('key')).toHaveLength(1);
    expect(out.querySelectorAll('staff-details')).toHaveLength(1);
    expect(out.querySelector('[number]:not(measure)')).toBeNull();
    const a = timeline(src, staff), b = timeline(out);
    expect(b.map(x => x.notes)).toEqual(a.map(x => x.notes));
    const full = timeline(src);
    expect(b.map(x => x.end)).toEqual(full.map(x => x.end));
    expect(b.map(x => x.maxT)).toEqual(full.map(x => x.maxT));
    const dirs = Array.from(out.querySelectorAll('direction')).map(d => d.textContent!.trim());
    expect(dirs.some(d => d.includes('Moderato'))).toBe(true); // no <staff>: kept
    expect(dirs.some(d => d.includes('legato'))).toBe(staff === 2);
    expect(out.querySelectorAll('direction dynamics').length).toBe(staff === 1 ? 1 : 0);
  });
}

test('keepStaff(2) includes the cross-staff note and keeps ties', async () => {
  const out = keepStaff(await load('piano-two-staves.musicxml'), 2);
  expect(timeline(out)[1].notes).toContain('E4@1');
  expect(out.querySelectorAll('tie')).toHaveLength(2);
});

test('keepStaff on a 1-staff part returns an equal copy', async () => {
  const src = await load('trumpet-ode.musicxml');
  const out = keepStaff(src, 1);
  expect(out).not.toBe(src);
  expect(new XMLSerializer().serializeToString(out)).toBe(new XMLSerializer().serializeToString(src));
});
