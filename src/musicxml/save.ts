import JSZip from 'jszip';
import { Instrument } from '../music/instruments';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8"?>';
const DOCTYPE =
  '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">';

export function serialize(doc: Document): string {
  let s = new XMLSerializer().serializeToString(doc);
  if (!/^\s*<\?xml/.test(s)) s = XML_DECL + '\n' + s;
  if (!/<!DOCTYPE/.test(s)) s = s.replace(/^(\s*<\?xml[^>]*\?>)\s*/, `$1\n${DOCTYPE}\n`);
  return s;
}

const clean = (s: string) =>
  s.replace(/♭/g, '-flat').replace(/♯/g, '-sharp').replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
const MAX_TITLE = 100;
const cleanTitle = (title: string) => clean(title).slice(0, MAX_TITLE).trim() || 'Untitled';

export function partFileName(title: string, inst: Instrument): string {
  return `${cleanTitle(title)} - ${clean(inst.name)}.musicxml`;
}

export function zipFileName(title: string): string {
  return `${cleanTitle(title)} - transposed parts.zip`;
}

export async function zipParts(files: { name: string; xml: string }[]): Promise<Blob> {
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.xml);
  return zip.generateAsync({ type: 'blob' });
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Some browsers start the download after click() returns; keep the URL alive a little while.
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
