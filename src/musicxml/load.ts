import JSZip from 'jszip';

export type LoadErrorKind = 'native-format' | 'pdf-or-image' | 'timewise' | 'not-musicxml' | 'too-large';

export class LoadError extends Error {
  kind: LoadErrorKind;
  constructor(kind: LoadErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'LoadError';
    this.kind = kind;
  }
}

const MAX_BYTES = 20 * 1024 * 1024;
const NATIVE = ['mscz', 'mscx', 'musx', 'mus', 'sib', 'dorico', 'ptb'];
const IMAGE = ['pdf', 'png', 'jpg', 'jpeg', 'heic', 'webp'];

const ext = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]+)$/) ?? [])[1] ?? '';

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new LoadError('not-musicxml', 'XML parse error');
  return doc;
}

async function unzipRoot(data: ArrayBuffer): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new LoadError('not-musicxml', 'Bad zip');
  }
  const container = zip.file('META-INF/container.xml');
  if (!container) throw new LoadError('not-musicxml', 'No container.xml');
  const cdoc = parseXml(await container.async('string'));
  const roots = Array.from(cdoc.getElementsByTagName('rootfile'));
  const path = (roots.find(r => !(r.getAttribute('media-type') ?? '').includes('pdf')) ?? roots[0])?.getAttribute('full-path');
  const file = path ? zip.file(path) : null;
  if (!file) throw new LoadError('not-musicxml', 'Rootfile missing');
  return file.async('string');
}

export async function loadMusicXml(name: string, data: ArrayBuffer): Promise<Document> {
  const e = ext(name);
  if (NATIVE.includes(e)) throw new LoadError('native-format');
  if (IMAGE.includes(e)) throw new LoadError('pdf-or-image');
  if (data.byteLength > MAX_BYTES) throw new LoadError('too-large');

  const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  const zipped = e === 'mxl' || (head[0] === 0x50 && head[1] === 0x4b);
  const text = zipped ? await unzipRoot(data) : new TextDecoder('utf-8').decode(data);

  const doc = parseXml(text);
  const root = doc.documentElement.nodeName;
  if (root === 'score-timewise') throw new LoadError('timewise');
  if (root !== 'score-partwise') throw new LoadError('not-musicxml', 'Unexpected root ' + root);
  return doc;
}
