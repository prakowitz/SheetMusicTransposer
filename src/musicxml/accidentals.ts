import { keyAlter } from '../music/pitch';

const STEPS = 'CDEFGAB';

const ACCIDENTAL: Record<string, string> = {
  '-2': 'flat-flat', '-1.5': 'three-quarters-flat', '-1': 'flat', '-0.5': 'quarter-flat',
  '0': 'natural', '0.5': 'quarter-sharp', '1': 'sharp', '1.5': 'three-quarters-sharp', '2': 'double-sharp',
};

// Elements that follow <accidental> inside <note> (MusicXML 4.0 schema order).
const AFTER_ACCIDENTAL = ['time-modification', 'stem', 'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play', 'listen'];
// Display attributes that would make a required accidental look optional.
const OPTIONAL_ATTRS = ['cautionary', 'parentheses', 'bracket', 'editorial'];

const kids = (el: Element, tag: string): Element[] => Array.from(el.children).filter(c => c.nodeName === tag);
const kid = (el: Element, tag: string): Element | undefined => kids(el, tag)[0];
const kidText = (el: Element, tag: string): string | null => {
  const c = kid(el, tag);
  return c ? (c.textContent ?? '').trim() : null;
};

/** A key signature as step (0-6) → alter. */
type Key = (step: number) => number;

function readKey(key: Element): Key {
  const fifthsText = kidText(key, 'fifths');
  if (fifthsText !== null) {
    const fifths = parseInt(fifthsText, 10) || 0;
    return step => keyAlter(step, fifths);
  }
  // Non-traditional key: <key-step>/<key-alter> pairs.
  const alters = new Map<number, number>();
  let step = -1;
  for (const c of Array.from(key.children)) {
    if (c.nodeName === 'key-step') step = STEPS.indexOf((c.textContent ?? '').trim().toUpperCase());
    else if (c.nodeName === 'key-alter' && step >= 0) alters.set(step, Number((c.textContent ?? '').trim()) || 0);
  }
  return s => alters.get(s) ?? 0;
}

function setAccidental(note: Element, value: string, keepDisplayAttrs: boolean): void {
  let acc = kid(note, 'accidental');
  if (!acc) {
    acc = note.ownerDocument.createElement('accidental');
    const before = Array.from(note.children).find(c => AFTER_ACCIDENTAL.includes(c.nodeName));
    note.insertBefore(acc, before ?? null);
  }
  acc.textContent = value;
  if (!keepDisplayAttrs) for (const a of OPTIONAL_ATTRS) acc.removeAttribute(a);
}

/**
 * Recompute <accidental> marks after transposing. Mutates `part` in place.
 * Accidentals last to the barline, per staff and per octave, across voices; notes tied in
 * from the previous bar show none and do not carry their alter to later notes in the bar.
 */
export function respellAccidentals(part: Document): void {
  for (const partEl of Array.from(part.documentElement.children).filter(c => c.nodeName === 'part')) {
    const plain: Key = () => 0;
    let defaultKey: Key = plain;
    const staffKeys = new Map<string, Key>();
    const keyFor = (staff: string): Key => staffKeys.get(staff) ?? defaultKey;

    for (const measure of kids(partEl, 'measure')) {
      const states = new Map<string, Map<string, number>>(); // staff → "step+octave" → alter
      for (const el of Array.from(measure.children)) {
        if (el.nodeName === 'attributes') {
          for (const key of kids(el, 'key')) {
            const n = key.getAttribute('number');
            if (n) staffKeys.set(n, readKey(key));
            else { defaultKey = readKey(key); staffKeys.clear(); }
          }
          continue;
        }
        if (el.nodeName !== 'note') continue;
        const pitch = kid(el, 'pitch');
        if (!pitch) continue;
        const step = STEPS.indexOf((kidText(pitch, 'step') ?? '').toUpperCase());
        if (step < 0) continue;
        const alter = Number(kidText(pitch, 'alter') ?? 0) || 0;
        const stepOctave = `${step}/${kidText(pitch, 'octave') ?? ''}`;
        const staff = kidText(el, 'staff') ?? '1';
        let state = states.get(staff);
        if (!state) states.set(staff, (state = new Map()));

        const tiedIn = kids(el, 'tie').some(t => t.getAttribute('type') === 'stop') && !state.has(stepOctave);
        if (tiedIn) {
          // The tie carries the pitch; the bar's later notes still need their own accidental.
          kid(el, 'accidental')?.remove();
          continue;
        }
        const expected = state.get(stepOctave) ?? keyFor(staff)(step);
        const value = ACCIDENTAL[String(alter)];
        const existing = kid(el, 'accidental');
        if (value === undefined) { // an alter we cannot name: leave whatever was written
          if (alter !== expected) state.set(stepOctave, alter);
          continue;
        }
        if (alter !== expected) {
          setAccidental(el, value, false);
          state.set(stepOctave, alter);
        } else if (existing && (existing.getAttribute('cautionary') === 'yes' || existing.getAttribute('parentheses') === 'yes')) {
          setAccidental(el, value, true);
        } else {
          existing?.remove();
        }
      }
    }
  }
}
