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

export function partFileName(title: string, inst: Instrument): string {
  const clean = (s: string) =>
    s.replace(/♭/g, '-flat').replace(/♯/g, '-sharp').replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  return `${clean(title)} - ${clean(inst.name)}.musicxml`;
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
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
