import { Interval, Pitch, transposePitch, intervalFifths, midi, spellMidi } from '../music/pitch';
import { planForKey, keyName, keyCount, sixAlternative } from '../music/keys';
import { Instrument, partInterval } from '../music/instruments';
import { respellAccidentals } from './accidentals';

export interface TransposeOptions { from: Instrument; to: Instrument; octaveShift: number }
export interface TransposeResult {
  doc: Document;
  /** Keys written the other way round. With `named`, written/shown are key names ("D♭ major"); else counts ("5 flats"). */
  respelledKeys: { measure: string; written: string; shown: string; named: boolean }[];
  warnings: string[];
}

type Plan = { interval: Interval; fifths: number; respelled: boolean };

const STEPS = 'CDEFGAB';

const kids = (el: Element, tag: string): Element[] => Array.from(el.children).filter(c => c.nodeName === tag);
const kid = (el: Element, tag: string): Element | undefined => kids(el, tag)[0];
const kidText = (el: Element, tag: string): string | null => {
  const c = kid(el, tag);
  return c ? (c.textContent ?? '').trim() : null;
};

/** Set (or create, right after `after`) a child with the given text; remove it when text is null. */
function setChild(parent: Element, tag: string, value: string | null, after: Element): void {
  const existing = kid(parent, tag);
  if (value === null) { existing?.remove(); return; }
  if (existing) { existing.textContent = value; return; }
  const el = parent.ownerDocument.createElement(tag);
  el.textContent = value;
  after.after(el);
}

/**
 * transposePitch, made safe for fractional (quarter-tone) alters, which can make it throw.
 * Falls back to spelling the nearest semitone and adding the leftover fraction back as alter.
 * Returns null (leave the pitch as written) if even that cannot be spelled.
 */
function transposeSafely(p: Pitch, plan: Plan, onQuarterTone: (rewritten: boolean) => void): Pitch | null {
  try {
    return transposePitch(p, plan.interval, plan.fifths);
  } catch {
    let r: Pitch | null = null;
    try {
      const m = midi(p) + plan.interval.semis;
      const q = spellMidi(Math.round(m), plan.fifths);
      const alter = q.alter + (m - Math.round(m));
      if (Math.abs(alter) <= 2) r = { ...q, alter };
    } catch {
      r = null;
    }
    onQuarterTone(r !== null);
    return r;
  }
}

/** Move a step/alter pair (note pitch or chord-symbol root/bass) and write it back. */
function movePitchElements(parent: Element, stepTag: string, alterTag: string, octaveTag: string | null, plan: Plan, onQuarterTone: (rewritten: boolean) => void): void {
  const stepEl = kid(parent, stepTag);
  if (!stepEl) return;
  const step = STEPS.indexOf((stepEl.textContent ?? '').trim().toUpperCase());
  if (step < 0) return;
  const alter = Number(kidText(parent, alterTag) ?? 0) || 0;
  const octEl = octaveTag ? kid(parent, octaveTag) : undefined;
  const octave = octEl ? parseInt(octEl.textContent ?? '4', 10) : 4;
  const p = transposeSafely({ step, alter, octave }, plan, onQuarterTone);
  if (!p) return;
  stepEl.textContent = STEPS[p.step];
  stepEl.removeAttribute('text'); // display text would still show the old letter
  setChild(parent, alterTag, p.alter === 0 ? null : String(p.alter), stepEl);
  if (octEl) octEl.textContent = String(p.octave);
}

/** The <transpose> contents for an instrument: within-octave diatonic/chromatic plus octave-change, same sign. */
function transposeValues(iv: Interval): { diatonic: number; chromatic: number; octave: number } {
  const octave = Math.trunc(iv.steps / 7);
  return { diatonic: iv.steps - 7 * octave, chromatic: iv.semis - 12 * octave, octave };
}

function fillTranspose(t: Element, iv: Interval): void {
  const v = transposeValues(iv);
  while (t.firstChild) t.removeChild(t.firstChild);
  const add = (tag: string, n: number) => {
    const el = t.ownerDocument.createElement(tag);
    el.textContent = String(n);
    t.appendChild(el);
  };
  add('diatonic', v.diatonic);
  add('chromatic', v.chromatic);
  if (v.octave !== 0) add('octave-change', v.octave);
}

// Elements that come after <transpose> inside <attributes> (MusicXML 4.0 schema order).
const AFTER_TRANSPOSE = ['for-part', 'directive', 'measure-style'];

// Elements that come after <key> inside <attributes> (MusicXML 4.0 schema order).
const AFTER_KEY = ['time', 'staves', 'part-symbol', 'instruments', 'clef', 'staff-details', 'transpose', ...AFTER_TRANSPOSE];

/** The first measure's <attributes>, created (before the music) if missing. */
function firstAttributes(part: Element): Element | null {
  const firstMeasure = kid(part, 'measure');
  if (!firstMeasure) return null;
  let attrs = kid(firstMeasure, 'attributes');
  if (!attrs) {
    attrs = part.ownerDocument.createElement('attributes');
    const firstMusic = Array.from(firstMeasure.children).find(c => c.nodeName !== 'print');
    firstMeasure.insertBefore(attrs, firstMusic ?? null);
  }
  return attrs;
}

/** A part with no key signature is in C (or concert C): give it <key><fifths>0</fifths></key> to transpose. */
function insertPlainKey(part: Element): void {
  const attrs = firstAttributes(part);
  if (!attrs) return;
  const key = part.ownerDocument.createElement('key');
  key.appendChild(Object.assign(part.ownerDocument.createElement('fifths'), { textContent: '0' }));
  const before = Array.from(attrs.children).find(c => AFTER_KEY.includes(c.nodeName));
  attrs.insertBefore(key, before ?? null);
}

function insertTranspose(part: Element, iv: Interval): void {
  const doc = part.ownerDocument;
  const attrs = firstAttributes(part);
  if (!attrs) return;
  const t = doc.createElement('transpose');
  fillTranspose(t, iv);
  const before = Array.from(attrs.children).find(c => AFTER_TRANSPOSE.includes(c.nodeName));
  attrs.insertBefore(t, before ?? null);
}

/**
 * How many notes would need a double sharp or flat under `plan`, from this <key> until the next
 * <key> that applies to the same staff (a key without a staff number applies to every staff).
 */
function doubleAccidentalsInRegion(partEl: Element, keyEl: Element, plan: Plan): number {
  const all = Array.from(partEl.querySelectorAll('attributes > key, measure > note'));
  const n = keyEl.getAttribute('number');
  const ended = new Set<string>(); // staves taken over by their own later key
  let count = 0;
  for (const el of all.slice(all.indexOf(keyEl) + 1)) {
    if (el.nodeName === 'key') {
      const m = el.getAttribute('number');
      if (!m || m === n) break;
      if (!n) ended.add(m);
      continue;
    }
    const staff = kidText(el, 'staff') ?? '1';
    const pitch = kid(el, 'pitch');
    if (!pitch || ended.has(staff) || (n && staff !== n)) continue;
    const step = STEPS.indexOf((kidText(pitch, 'step') ?? '').toUpperCase());
    if (step < 0) continue;
    const moved = transposeSafely({ step, alter: Number(kidText(pitch, 'alter') ?? 0) || 0, octave: parseInt(kidText(pitch, 'octave') ?? '4', 10) }, plan, () => {});
    if (moved && Math.abs(moved.alter) === 2) count++;
  }
  return count;
}

const PITCHED_CLEF_SIGNS = ['G', 'F', 'C'];

/**
 * Which clefs a target instrument reads. 'treble': F and C clefs become treble.
 * 'bass': treble clefs become bass. 'any': clefs stay as written (instruments that read several clefs).
 */
type ClefRule = 'treble' | 'bass' | 'any';
const READS_SEVERAL_CLEFS = ['concert', 'marimba'];
const BASS_ONLY = ['bsn', 'tbn', 'euph', 'tuba', 'sbass', 'timp'];
function clefRuleFor(to: Instrument): ClefRule {
  if (READS_SEVERAL_CLEFS.includes(to.id)) return 'any';
  if (BASS_ONLY.includes(to.id)) return 'bass';
  return to.clef === 'treble' ? 'treble' : 'any';
}

/** Rewrite one <clef> for the target; percussion, TAB and 'none' clefs are left alone. True if it changed. */
function rewriteClef(clef: Element, rule: ClefRule): boolean {
  const signEl = kid(clef, 'sign');
  const sign = (signEl?.textContent ?? '').trim();
  if (!signEl || !PITCHED_CLEF_SIGNS.includes(sign)) return false;
  const to = rule === 'treble' && sign !== 'G' ? ['G', '2'] : rule === 'bass' && sign === 'G' ? ['F', '4'] : null;
  if (!to) return false;
  signEl.textContent = to[0];
  setChild(clef, 'line', to[1], signEl);
  kid(clef, 'clef-octave-change')?.remove();
  return true;
}

export function transposePart(part: Document, o: TransposeOptions): TransposeResult {
  const doc = part.cloneNode(true) as Document;
  const iv = partInterval(o.from, o.to, o.octaveShift);
  const respelledKeys: TransposeResult['respelledKeys'] = [];
  const warnings: string[] = [];
  const concertTarget = o.to.transpose.steps === 0 && o.to.transpose.semis === 0;
  const clefRule = clefRuleFor(o.to);

  // Part name.
  for (const sp of Array.from(doc.getElementsByTagName('score-part'))) {
    const nameEl = kid(sp, 'part-name');
    const original = nameEl ? (nameEl.textContent ?? '').trim() : '';
    const newName = original ? `${o.to.name} (from ${original})` : o.to.name;
    if (nameEl) nameEl.textContent = newName;
    else sp.insertBefore(Object.assign(doc.createElement('part-name'), { textContent: newName }), sp.firstChild);
    kid(sp, 'part-name-display')?.remove(); // would override the new name on screen
    const abbr = kid(sp, 'part-abbreviation');
    if (abbr) abbr.textContent = o.to.name; // never leave e.g. 'Tpt.' on an alto part
    kid(sp, 'part-abbreviation-display')?.remove();
    for (const si of kids(sp, 'score-instrument')) {
      const instName = kid(si, 'instrument-name');
      if (instName) instName.textContent = o.to.name;
    }
  }

  for (const partEl of Array.from(doc.documentElement.children).filter(c => c.nodeName === 'part')) {
    // Plan per staff; staff '' is the default for staves without their own numbered key.
    const initial = planForKey(iv, 0);
    let defaultPlan: Plan = initial;
    const staffPlans = new Map<string, Plan>();
    const planFor = (staff: string): Plan => staffPlans.get(staff) ?? defaultPlan;
    const staffOf = (el: Element): string => kidText(el, 'staff') ?? '1';
    let sawTranspose = false;
    const changedClefStaves = new Set<string>();
    if (partEl.getElementsByTagName('key').length === 0) insertPlainKey(partEl); // transposed below like any key

    for (const measure of kids(partEl, 'measure')) {
      const mNum = measure.getAttribute('number') ?? '?';
      const quarterTone = (what: 'note' | 'chord symbol') => (rewritten: boolean) => {
        const w = `Measure ${mNum}: quarter-tone ${what} ${rewritten ? 'rewritten' : 'left as written'} — check this part.`;
        if (!warnings.includes(w)) warnings.push(w);
      };
      for (const el of Array.from(measure.children)) {
        if (el.nodeName === 'attributes') {
          const plans = new Map<Element, Plan>();
          for (const key of kids(el, 'key')) {
            const fifthsEl = kid(key, 'fifths');
            if (!fifthsEl) {
              warnings.push(`Measure ${mNum}: unusual key signature left as written — check this part.`);
              continue;
            }
            plans.set(key, planForKey(iv, parseInt((fifthsEl.textContent ?? '0').trim(), 10) || 0));
          }
          // At exactly 6 sharps or flats either spelling is a real key: use the one with fewer double accidentals,
          // decided once for all the keys here that land on it so the staves agree. A concert-pitch part keeps the composer's.
          for (const six of [6, -6]) {
            const landing = Array.from(plans).filter(([, p]) => p.fifths === six);
            if (!landing.length || o.to.id === 'concert') continue;
            const doubles = (alt: boolean) => landing.reduce((sum, [key, p]) => sum + doubleAccidentalsInRegion(partEl, key, alt ? sixAlternative(p)! : p), 0);
            if (doubles(true) < doubles(false)) for (const [key, p] of landing) plans.set(key, sixAlternative(p)!);
          }
          for (const [key, plan] of plans) {
            const fifthsEl = kid(key, 'fifths')!;
            const fifths = parseInt((fifthsEl.textContent ?? '0').trim(), 10) || 0;
            const n = key.getAttribute('number');
            const prevShown = n ? planFor(n).fifths : defaultPlan.fifths;
            if (n) staffPlans.set(n, plan);
            else { defaultPlan = plan; staffPlans.clear(); }
            fifthsEl.textContent = String(plan.fifths);
            const cancel = kid(key, 'cancel');
            if (cancel) cancel.textContent = String(prevShown);
            if (plan.respelled) {
              const modeText = kidText(key, 'mode');
              const mode = modeText === 'minor' ? 'minor' : 'major';
              const written = fifths + intervalFifths(iv);
              const entry = modeText
                ? { measure: mNum, written: keyName(written, mode), shown: keyName(plan.fifths, mode), named: true }
                : { measure: mNum, written: keyCount(written), shown: keyCount(plan.fifths), named: false };
              if (!respelledKeys.some(k => k.measure === entry.measure && k.written === entry.written && k.shown === entry.shown)) respelledKeys.push(entry);
            }
          }
          for (const t of kids(el, 'transpose')) {
            sawTranspose = true;
            if (concertTarget) t.remove();
            else fillTranspose(t, o.to.transpose);
          }
          for (const clef of kids(el, 'clef')) {
            if (rewriteClef(clef, clefRule)) changedClefStaves.add(clef.getAttribute('number') ?? '1');
          }
        } else if (el.nodeName === 'note') {
          const pitch = kid(el, 'pitch');
          if (pitch) movePitchElements(pitch, 'step', 'alter', 'octave', planFor(staffOf(el)), quarterTone('note'));
          if (kids(el, 'notations').some(n => n.getElementsByTagName('accidental-mark').length > 0)) {
            // A trill or turn's accidental depends on the note above or below in the new key: not rewritten.
            const w = `Measure ${mNum}: ornament accidental left as written — check it.`;
            if (!warnings.includes(w)) warnings.push(w);
          }
        } else if (el.nodeName === 'harmony') {
          const plan = planFor(staffOf(el));
          for (const root of kids(el, 'root')) movePitchElements(root, 'root-step', 'root-alter', null, plan, quarterTone('chord symbol'));
          for (const bass of kids(el, 'bass')) movePitchElements(bass, 'bass-step', 'bass-alter', null, plan, quarterTone('chord symbol'));
        }
      }
    }

    // A rest placed for the old clef would sit in the wrong spot under the new one.
    for (const rest of Array.from(partEl.getElementsByTagName('rest'))) {
      const note = rest.parentElement;
      if (!note || !changedClefStaves.has(staffOf(note))) continue;
      kid(rest, 'display-step')?.remove();
      kid(rest, 'display-octave')?.remove();
    }

    if (!sawTranspose && !concertTarget) insertTranspose(partEl, o.to.transpose);
  }

  respellAccidentals(doc);
  return { doc, respelledKeys, warnings };
}
