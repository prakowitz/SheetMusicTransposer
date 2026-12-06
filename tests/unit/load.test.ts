import { test, expect } from 'vitest';
import fs from 'node:fs';
import { loadMusicXml } from '../../src/musicxml/load';

const buf = (f: string): ArrayBuffer => {
  const b = fs.readFileSync(new URL('../fixtures/' + f, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const enc = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;

test('loads .musicxml', async () => expect((await loadMusicXml('a.musicxml', buf('trumpet-ode.musicxml'))).documentElement.nodeName).toBe('score-partwise'));
test('loads .mxl', async () => expect((await loadMusicXml('a.mxl', buf('sample.mxl'))).querySelectorAll('note').length).toBeGreaterThan(0));
test('zip header detected without .mxl extension', async () => expect((await loadMusicXml('a.xml', buf('sample.mxl'))).documentElement.nodeName).toBe('score-partwise'));
test.each([['song.mscz', 'native-format'], ['song.musx', 'native-format'], ['part.pdf', 'pdf-or-image'], ['part.jpg', 'pdf-or-image']])('%s → %s', async (n, kind) =>
  await expect(loadMusicXml(n, new ArrayBuffer(8))).rejects.toMatchObject({ kind }));
test('garbage xml', async () => await expect(loadMusicXml('x.xml', enc('<html><body>hi'))).rejects.toMatchObject({ kind: 'not-musicxml' }));
test('non-partwise root', async () => await expect(loadMusicXml('x.xml', enc('<html/>'))).rejects.toMatchObject({ kind: 'not-musicxml' }));
test('timewise', async () => await expect(loadMusicXml('x.xml', enc('<score-timewise/>'))).rejects.toMatchObject({ kind: 'timewise' }));
test('too large', async () => await expect(loadMusicXml('x.xml', new ArrayBuffer(20 * 1024 * 1024 + 1))).rejects.toMatchObject({ kind: 'too-large' }));
test('bad zip', async () => await expect(loadMusicXml('x.mxl', enc('PKnope'))).rejects.toMatchObject({ kind: 'not-musicxml' }));
