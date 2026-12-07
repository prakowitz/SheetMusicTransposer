import { Interval } from '../music/pitch';
import { Instrument, detectInstrumentWithReason } from '../music/instruments';

export interface PartInfo {
  id: string;
  name: string;
  transpose: Interval | null;
  pitched: boolean;
  detected: Instrument | null;
  /** The part's name and its <transpose> point to different instruments. */
  mismatch: boolean;
}

const childText = (el: Element | null, tag: string): string | null => {
  const c = el ? Array.from(el.children).find(x => x.nodeName === tag) : undefined;
  return c ? (c.textContent ?? '').trim() : null;
};

function readTranspose(part: Element): Interval | null {
  const t = part.getElementsByTagName('transpose')[0];
  if (!t) return null;
  const oct = parseInt(childText(t, 'octave-change') ?? '0', 10) || 0;
  return {
    steps: (parseInt(childText(t, 'diatonic') ?? '0', 10) || 0) + 7 * oct,
    semis: (parseInt(childText(t, 'chromatic') ?? '0', 10) || 0) + 12 * oct,
  };
}

export function listParts(doc: Document): PartInfo[] {
  const bodies = new Map<string, Element>();
  for (const p of Array.from(doc.getElementsByTagName('part'))) bodies.set(p.getAttribute('id') ?? '', p);

  return Array.from(doc.getElementsByTagName('score-part')).map(sp => {
    const id = sp.getAttribute('id') ?? '';
    const name = childText(sp, 'part-name') || childText(sp, 'part-abbreviation') || '';
    const body = bodies.get(id) ?? null;
    const transpose = body ? readTranspose(body) : null;
    const pitched = body ? body.getElementsByTagName('pitch').length > 0 : false;
    const { instrument, mismatch } = detectInstrumentWithReason(name, transpose);
    return { id, name, transpose, pitched, detected: instrument, mismatch };
  });
}

export function extractPart(doc: Document, partId: string): Document {
  const src = doc.documentElement;
  const body = Array.from(src.children).find(c => c.nodeName === 'part' && c.getAttribute('id') === partId);
  const scorePart = Array.from(doc.getElementsByTagName('score-part')).find(s => s.getAttribute('id') === partId);
  if (!body || !scorePart) throw new Error('No such part: ' + partId);

  const out = doc.implementation.createDocument(null, 'score-partwise', null);
  const root = out.documentElement;
  for (const a of Array.from(src.attributes)) root.setAttribute(a.name, a.value);
  const keep = ['work', 'movement-number', 'movement-title', 'identification', 'defaults'];
  for (const c of Array.from(src.children)) {
    if (keep.includes(c.nodeName)) root.appendChild(out.importNode(c, true));
  }
  const partList = out.createElement('part-list');
  partList.appendChild(out.importNode(scorePart, true));
  root.appendChild(partList);
  root.appendChild(out.importNode(body, true));
  return out;
}

/**
 * The score's title: work title, else movement title, else the words of the first credit typed
 * "title" (or, when no credit has a type, the first credit's words), else ''.
 */
export function scoreTitle(doc: Document): string {
  const first = (tag: string) => (doc.getElementsByTagName(tag)[0]?.textContent ?? '').trim();
  const direct = first('work-title') || first('movement-title');
  if (direct) return direct;
  const credits = Array.from(doc.documentElement.children).filter(c => c.nodeName === 'credit');
  const typed = credits.some(c => childText(c, 'credit-type') !== null);
  const credit = typed
    ? credits.find(c => Array.from(c.children).some(x => x.nodeName === 'credit-type' && (x.textContent ?? '').trim() === 'title'))
    : credits.find(c => childText(c, 'credit-words'));
  if (!credit) return '';
  const pieces = Array.from(credit.children).filter(c => c.nodeName === 'credit-words').map(c => c.textContent ?? '');
  return pieces.join('').replace(/\s+/g, ' ').trim();
}
