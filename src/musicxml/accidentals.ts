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

/** A note tied from the one before it: <tie type="stop"/> or <notations><tied type="stop"/>. */
const isTieStop = (note: Element): boolean =>
  kids(note, 'tie').some(t => t.getAttribute('type') === 'stop') ||
  kids(note, 'notations').some(n => kids(n, 'tied').some(t => t.getAttribute('type') === 'stop'));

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

const durationOf = (el: Element): number => Number(kidText(el, 'duration') ?? 0) || 0;

/**
 * A measure's <attributes> and <note> elements in the order they are heard: by onset, found from
 * <duration>, <backup> and <forward>. Chord notes share the onset of the note before them; grace
 * notes (no duration) sit at their main note's onset. Equal onsets keep file order.
 */
export function inTimeOrder(measure: Element): Element[] {
  const events: { el: Element; at: number; i: number }[] = [];
  let pos = 0;
  let lastOnset = 0;
  for (const el of Array.from(measure.children)) {
    if (el.nodeName === 'backup') pos -= durationOf(el);
    else if (el.nodeName === 'forward') pos += durationOf(el);
    else if (el.nodeName === 'attributes') events.push({ el, at: pos, i: events.length });
    else if (el.nodeName === 'note') {
      const chord = kid(el, 'chord') !== undefined;
      const at = chord ? lastOnset : pos;
      events.push({ el, at, i: events.length });
      if (!chord) {
        lastOnset = at;
        if (!kid(el, 'grace')) pos += durationOf(el);
      }
    }
  }
  return events.sort((a, b) => a.at - b.at || a.i - b.i).map(e => e.el);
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

    // staff → "step/octave" → last alter heard in the previous measure (for courtesy accidentals).
    let previous = new Map<string, Map<string, number>>();
    for (const measure of kids(partEl, 'measure')) {
      const states = new Map<string, Map<string, number>>(); // staff → "step/octave" → alter in force
      const tiedCarry = new Map<string, Map<string, number>>(); // staff → "step/octave" → alter tied in
      const heard = new Map<string, Map<string, number>>(); // staff → "step/octave" → last alter in this bar
      const forStaff = (m: Map<string, Map<string, number>>, staff: string): Map<string, number> => {
        let v = m.get(staff);
        if (!v) m.set(staff, (v = new Map()));
        return v;
      };
      for (const el of inTimeOrder(measure)) {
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
        const state = forStaff(states, staff);
        const carry = forStaff(tiedCarry, staff);
        forStaff(heard, staff).set(stepOctave, alter);

        if (isTieStop(el) && !state.has(stepOctave)) {
          // The tie carries the pitch; the bar's later notes still need their own accidental.
          kid(el, 'accidental')?.remove();
          carry.set(stepOctave, alter);
          continue;
        }
        const keyExpected = keyFor(staff)(step);
        const expected = state.get(stepOctave) ?? keyExpected;
        const value = ACCIDENTAL[String(alter)];
        const existing = kid(el, 'accidental');
        if (value === undefined) { // an alter we cannot name: leave whatever was written
          if (alter !== expected) state.set(stepOctave, alter);
          continue;
        }
        const carried = state.has(stepOctave) ? undefined : carry.get(stepOctave);
        const prevAlter = previous.get(staff)?.get(stepOctave);
        if (alter !== expected) {
          setAccidental(el, value, false);
          state.set(stepOctave, alter);
        } else if (carried !== undefined && carried !== alter) {
          // e.g. F♯ tied into the bar, then F: the natural must stay, as a courtesy.
          setAccidental(el, value, false);
          kid(el, 'accidental')!.setAttribute('cautionary', 'yes');
          state.set(stepOctave, alter);
        } else if (existing && (existing.getAttribute('cautionary') === 'yes' || existing.getAttribute('parentheses') === 'yes')) {
          setAccidental(el, value, true);
        } else if (existing && prevAlter !== undefined && prevAlter !== alter) {
          // The source wrote it, and it cancels last bar's accidental: keep it as a courtesy.
          setAccidental(el, value, true);
          existing.setAttribute('cautionary', 'yes');
        } else {
          existing?.remove();
        }
      }
      previous = heard;
    }
  }
}
