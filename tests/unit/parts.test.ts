import { test, expect } from 'vitest';
import fs from 'node:fs';
import { loadMusicXml } from '../../src/musicxml/load';
import { listParts, extractPart } from '../../src/musicxml/parts';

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
