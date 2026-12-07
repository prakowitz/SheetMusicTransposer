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

/** How many staves the part has (its <staves> value, 1 when absent). */
export function staffCount(part: Document): number {
  const n = parseInt((part.getElementsByTagName('staves')[0]?.textContent ?? '').trim(), 10);
  return n > 1 ? n : 1;
}

const kid = (e: Element, tag: string): Element | undefined => Array.from(e.children).find(c => c.nodeName === tag);

/**
 * A copy of the part holding only one staff, as a 1-staff part. Everything keeps its place in time:
 * a removed note leaves a <forward> of the same length so later notes stay put.
 */
export function keepStaff(part: Document, staff: number): Document {
  const out = part.cloneNode(true) as Document;
  if (staffCount(out) < 2) return out;
  const staffOf = (e: Element): number => parseInt((kid(e, 'staff')?.textContent ?? '').trim(), 10) || 1;
  const others = (e: Element): boolean => {
    const n = e.getAttribute('number');
    return n !== null && parseInt(n, 10) !== staff;
  };

  for (const m of Array.from(out.getElementsByTagName('measure'))) {
    for (const c of Array.from(m.children)) {
      switch (c.nodeName) {
        case 'note': {
          if (staffOf(c) !== staff) {
            let promoted = false;
            if (!kid(c, 'chord') && !kid(c, 'grace')) {
              // A chord whose head leaves: its first member on this staff becomes the new head.
              for (let n = c.nextElementSibling; n && n.nodeName === 'note' && kid(n, 'chord'); n = n.nextElementSibling) {
                if (staffOf(n) === staff) { kid(n, 'chord')!.remove(); promoted = true; break; }
              }
            }
            if (!promoted && !kid(c, 'chord') && !kid(c, 'grace')) {
              const fwd = out.createElement('forward');
              const dur = out.createElement('duration');
              dur.textContent = (kid(c, 'duration')?.textContent ?? '0').trim();
              fwd.appendChild(dur);
              const voice = kid(c, 'voice');
              if (voice) fwd.appendChild(voice.cloneNode(true));
              m.insertBefore(fwd, c);
            }
            c.remove();
          } else kid(c, 'staff')?.remove();
          break;
        }
        case 'forward': // another staff's forward still moves the clock, so it stays (without its staff)
          kid(c, 'staff')?.remove();
          break;
        case 'direction':
        case 'harmony':
        case 'figured-bass':
          if (kid(c, 'staff') && staffOf(c) !== staff) c.remove();
          else kid(c, 'staff')?.remove();
          break;
        case 'attributes':
          for (const a of Array.from(c.children)) {
            if (a.nodeName === 'staves' || a.nodeName === 'part-symbol') a.remove();
            else if (others(a)) a.remove();
            else a.removeAttribute('number');
          }
          break;
        case 'print':
          for (const a of Array.from(c.children)) {
            if (a.nodeName !== 'staff-layout') continue;
            if (others(a)) a.remove();
            else a.removeAttribute('number');
          }
          break;
      }
    }
  }
  return out;
}
