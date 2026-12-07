import { test, expect, vi } from 'vitest';
import JSZip from 'jszip';
import { load, I } from './helpers';
import { serialize, partFileName, zipParts, zipFileName, downloadBlob } from '../../src/musicxml/save';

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
test('file name without a title', () => expect(partFileName('', I('asax'))).toBe('Untitled - E-flat Alto Sax.musicxml'));
test('zip name', () => {
  expect(zipFileName('Ode to Joy')).toBe('Ode to Joy - transposed parts.zip');
  expect(zipFileName('  ')).toBe('Untitled - transposed parts.zip');
});
test('download keeps the link alive long enough, then frees it', () => {
  vi.useFakeTimers();
  const revoke = vi.fn();
  const origCreate = URL.createObjectURL, origRevoke = URL.revokeObjectURL;
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = revoke;
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    downloadBlob(new Blob(['x']), 'a.txt');
    vi.advanceTimersByTime(1000);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(revoke).toHaveBeenCalledWith('blob:x');
  } finally {
    URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke; click.mockRestore(); vi.useRealTimers();
  }
});
test('a long title is cut to 100 characters in file names', () => {
  const long = 'A'.repeat(150);
  expect(partFileName(long, I('asax'))).toBe(`${'A'.repeat(100)} - E-flat Alto Sax.musicxml`);
  expect(zipFileName(long)).toBe(`${'A'.repeat(100)} - transposed parts.zip`);
  expect(partFileName(`${'B'.repeat(99)} C`, I('asax'))).toBe(`${'B'.repeat(99)} - E-flat Alto Sax.musicxml`); // no trailing space
});
