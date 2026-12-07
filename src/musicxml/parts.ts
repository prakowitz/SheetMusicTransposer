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
const staffOf = (e: Element): number => parseInt((kid(e, 'staff')?.textContent ?? '').trim(), 10) || 1;
const voiceOf = (e: Element): string => (kid(e, 'voice')?.textContent ?? '').trim() || '1';
const num = (e: Element, tag: string): number => Number((kid(e, tag)?.textContent ?? '').trim()) || 0;

/** Each voice's home staff: the staff holding most of its notes in the part (a tie goes to the lower staff). */
function homeStaves(part: Document): Map<string, number> {
  const counts = new Map<string, Map<number, number>>();
  for (const n of Array.from(part.getElementsByTagName('note'))) {
    const c = counts.get(voiceOf(n)) ?? new Map<number, number>();
    c.set(staffOf(n), (c.get(staffOf(n)) ?? 0) + 1);
    counts.set(voiceOf(n), c);
  }
  const home = new Map<string, number>();
  for (const [voice, c] of counts) {
    const [best] = Array.from(c).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    home.set(voice, best);
  }
  return home;
}

/** Remove a mark; drop its <notations> or <direction-type> (and then <direction>) if that leaves them empty. */
function dropMark(e: Element): void {
  const parent = e.parentElement;
  e.remove();
  if (!parent || parent.children.length > 0) return;
  if (parent.nodeName === 'notations') parent.remove();
  if (parent.nodeName === 'direction-type') {
    const dir = parent.parentElement;
    parent.remove();
    if (dir && !kid(dir, 'direction-type')) dir.remove();
  }
}

/**
 * Starts paired with their stops (ties by pitch, slurs by number, wedges by staff and number),
 * in the order they appear. Unpaired marks are left out.
 */
function markPairs(part: Document): [Element, Element][] {
  const pairs: [Element, Element][] = [];
  const pairUp = (marks: Element[], key: (m: Element) => string, isStart: (m: Element) => boolean) => {
    const open = new Map<string, Element[]>();
    for (const m of marks) {
      const type = m.getAttribute('type');
      const list = open.get(key(m)) ?? [];
      open.set(key(m), list);
      if (isStart(m)) list.push(m);
      else if (type === 'stop' && list.length) pairs.push([list.shift()!, m]);
    }
  };
  const all = (tag: string) => Array.from(part.getElementsByTagName(tag));
  const noteOf = (m: Element) => m.closest('note')!;
  const pitchKey = (m: Element) => {
    const n = noteOf(m), p = n ? kid(n, 'pitch') : undefined;
    return p ? `${kid(p, 'step')?.textContent}${num(p, 'alter')}${kid(p, 'octave')?.textContent}` : '';
  };
  const started = (m: Element) => m.getAttribute('type') === 'start';
  pairUp(all('tie'), pitchKey, started); // a tie may join two voices
  pairUp(all('tied'), pitchKey, started);
  pairUp(all('slur'), m => m.getAttribute('number') ?? '1', started);
  pairUp(all('wedge'), m => `${staffOf(m.closest('direction')!)} ${m.getAttribute('number') ?? '1'}`,
    m => m.getAttribute('type') === 'crescendo' || m.getAttribute('type') === 'diminuendo');
  return pairs;
}

// Directions that speak for the whole part, wherever they sit.
const PART_WIDE = ['metronome', 'rehearsal', 'segno', 'coda'];

/** Whether a direction placed on another staff also belongs on the kept one. */
function keepFromOtherStaff(d: Element, keptDynamicsAt: Set<number>, at: number): boolean {
  const marks = Array.from(d.children).filter(c => c.nodeName === 'direction-type').flatMap(t => Array.from(t.children).map(c => c.nodeName));
  if (marks.some(m => PART_WIDE.includes(m))) return true;
  if (marks.includes('words') && (kid(d, 'sound')?.hasAttribute('tempo') || d.getAttribute('placement') === 'above')) return true;
  return marks.some(m => m === 'dynamics' || m === 'wedge') && !keptDynamicsAt.has(at);
}

/**
 * A copy of the part holding only one staff, as a 1-staff part. Everything keeps its place in time.
 * Each voice goes with its home staff as a whole, including notes that cross to the other staff;
 * a removed voice's note leaves a <forward> of the same length so later notes stay put.
 * Ties, slurs and hairpins that lose their other end are dropped.
 */
export function keepStaff(part: Document, staff: number): Document {
  const out = part.cloneNode(true) as Document;
  if (staffCount(out) < 2) return out;
  const others = (e: Element): boolean => {
    const n = e.getAttribute('number');
    return n !== null && parseInt(n, 10) !== staff;
  };
  const home = homeStaves(out);
  const pairs = markPairs(out);

  for (const m of Array.from(out.getElementsByTagName('measure'))) {
    // When each child happens, in the measure's time.
    const at = new Map<Element, number>();
    let t = 0;
    for (const c of Array.from(m.children)) {
      at.set(c, t + (c.nodeName === 'direction' ? num(c, 'offset') : 0));
      if (c.nodeName === 'backup') t -= num(c, 'duration');
      if (c.nodeName === 'forward' || (c.nodeName === 'note' && !kid(c, 'chord') && !kid(c, 'grace'))) t += num(c, 'duration');
    }
    const keptDynamicsAt = new Set(Array.from(m.children)
      .filter(c => c.nodeName === 'direction' && staffOf(c) === staff && c.querySelector('direction-type > dynamics, direction-type > wedge'))
      .map(c => at.get(c)!));

    let keptVoice = true; // the current chord's head is kept; its members follow it
    for (const c of Array.from(m.children)) {
      switch (c.nodeName) {
        case 'note': {
          if (!kid(c, 'chord')) keptVoice = home.get(voiceOf(c)) === staff;
          if (keptVoice) {
            const rest = kid(c, 'rest');
            if (rest && staffOf(c) !== staff) { // placed for the other staff's clef
              kid(rest, 'display-step')?.remove();
              kid(rest, 'display-octave')?.remove();
            }
            kid(c, 'staff')?.remove();
          } else {
            if (!kid(c, 'chord') && !kid(c, 'grace')) {
              const fwd = out.createElement('forward');
              const dur = out.createElement('duration');
              dur.textContent = (kid(c, 'duration')?.textContent ?? '0').trim();
              fwd.appendChild(dur);
              const voice = kid(c, 'voice');
              if (voice) fwd.appendChild(voice.cloneNode(true));
              m.insertBefore(fwd, c);
            }
            c.remove();
          }
          break;
        }
        case 'forward': // another staff's forward still moves the clock, so it stays (without its staff)
          kid(c, 'staff')?.remove();
          break;
        case 'direction': {
          const other = kid(c, 'staff') && staffOf(c) !== staff;
          if (other && !keepFromOtherStaff(c, keptDynamicsAt, at.get(c)!)) { c.remove(); break; }
          kid(c, 'staff')?.remove();
          // A single-line part never pedals; another staff's octave lines don't apply here.
          for (const mark of Array.from(c.querySelectorAll('direction-type > pedal, direction-type > octave-shift'))) {
            if (mark.nodeName === 'pedal' || other) dropMark(mark);
          }
          break;
        }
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

  for (const [a, b] of pairs) {
    const lost = (e: Element) => !out.contains(e);
    if (lost(a) && !lost(b)) dropMark(b);
    else if (lost(b) && !lost(a)) dropMark(a);
  }
  return out;
}
