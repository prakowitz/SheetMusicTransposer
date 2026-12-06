import { test, expect } from 'vitest';
import JSZip from 'jszip';
import { load, I } from './helpers';
import { serialize, partFileName, zipParts, zipFileName } from '../../src/musicxml/save';

test('file name', () => expect(partFileName('Ode to Joy', I('asax'))).toBe('Ode to Joy - E-flat Alto Sax.musicxml'));
test('file name strips bad characters', () => expect(partFileName('A/B: "C"?', I('asax'))).toBe('AB C - E-flat Alto Sax.musicxml'));
test('serialize round-trips', async () => { const d = await load('trumpet-ode.musicxml'); expect(new DOMParser().parseFromString(serialize(d), 'application/xml').querySelectorAll('note').length).toBe(d.querySelectorAll('note').length); });
test('serialize adds declaration and doctype once', async () => {
  const d = await load('trumpet-ode.musicxml');
  const s = serialize(d);
  expect(s.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  expect(s.match(/<!DOCTYPE/g)?.length).toBe(1);
  expect(s).toContain('MusicXML 4.0 Partwise');
  const again = serialize(new DOMParser().parseFromString(s, 'application/xml'));
  expect(again.match(/<\?xml/g)?.length).toBe(1);
  expect(again.match(/<!DOCTYPE/g)?.length).toBe(1);
});
test('zip holds every part', async () => { const z = await JSZip.loadAsync(await zipParts([{ name: 'a.musicxml', xml: '<a/>' }, { name: 'b.musicxml', xml: '<b/>' }])); expect(Object.keys(z.files).sort()).toEqual(['a.musicxml', 'b.musicxml']); });
test('zip name', () => {
  expect(zipFileName('Ode to Joy')).toBe('Ode to Joy - transposed parts.zip');
  expect(zipFileName('  ')).toBe('Untitled - transposed parts.zip');
});
