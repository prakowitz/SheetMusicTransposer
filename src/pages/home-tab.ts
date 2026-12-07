import type { Instrument } from '../music/instruments';
import { transposePart, type TransposeResult } from '../musicxml/transpose';
import { outOfRange, writtenNotes, bestOctaveShift, summarizeRange, markOutOfRange } from '../musicxml/range';
import { serialize } from '../musicxml/save';
import { staffCount, keepStaff } from '../musicxml/parts';
import { renderScore, clearScore } from '../render/osmd';

export const DRAW_FAIL = "We couldn't draw this part. The file may use something we don't support yet.";
const REWRITE_FAIL = "We couldn't rewrite this part. The file may use something we don't support yet.";
const OCTAVES: [number, string][] = [
  [-2, '2 octaves lower'],
  [-1, '1 octave lower'],
  [0, 'Usual octave'],
  [1, '1 octave higher'],
  [2, '2 octaves higher'],
];

/** Which staff of a multi-staff source this tab keeps: 1-based, or 'all'. */
type StaffChoice = number | 'all';
const ALL_STAVES_BY_DEFAULT = ['concert', 'marimba'];

export interface TabSource { part: Document; from: Instrument }

let nextId = 0;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(tag), props);

/** One target instrument: its tab, its panel (octave, notices, preview) and its transposed part. */
export class TargetTab {
  readonly inst: Instrument;
  readonly tab: HTMLButtonElement;
  readonly panel: HTMLElement;
  result: TransposeResult | null = null;
  octave = 0;
  staff: StaffChoice = 1;
  private work: Document | null = null; // the source part with only the chosen staff
  private staves = 1;
  private readonly staffSel: HTMLSelectElement;
  private readonly staffLabel: HTMLLabelElement;
  private readonly row: HTMLElement;
  private src: TabSource | null = null;
  private xml: string | null = null;
  private previewXml: string | null = null; // `xml` with out-of-range notes coloured, for the screen only
  private readonly octaveSel: HTMLSelectElement;
  private readonly notes: HTMLElement;
  private readonly status: HTMLElement;
  private readonly sheet: HTMLElement;
  private gen = 0; // bumped whenever what should be on screen changes
  private drawnGen = -1; // the gen last drawn (or attempted)
  private rendering = false;

  constructor(inst: Instrument) {
    this.inst = inst;
    const id = `t${nextId++}`;
    this.tab = el('button', { type: 'button', className: 'tab', id: `${id}-tab`, textContent: inst.name, tabIndex: -1 });
    this.tab.setAttribute('role', 'tab');
    this.tab.setAttribute('aria-selected', 'false');
    this.tab.setAttribute('aria-controls', `${id}-panel`);

    this.panel = el('div', { className: 'tabpanel', id: `${id}-panel`, hidden: true, tabIndex: 0 });
    this.panel.setAttribute('role', 'tabpanel');
    this.panel.setAttribute('aria-labelledby', this.tab.id);

    const row = el('div', { className: 'row' });
    this.row = row;
    this.staffSel = el('select', { id: `${id}-staff` });
    this.staffLabel = el('label', { htmlFor: this.staffSel.id, textContent: 'Staff' });
    this.staffSel.addEventListener('change', () => {
      this.staff = this.staffSel.value === 'all' ? 'all' : Number(this.staffSel.value);
      this.refit();
      this.update();
    });
    this.octaveSel = el('select', { id: `${id}-oct` });
    row.append(el('label', { htmlFor: this.octaveSel.id, textContent: 'Octave' }), this.octaveSel);
    this.octaveSel.addEventListener('change', () => {
      this.octave = Number(this.octaveSel.value);
      this.update();
    });
    this.notes = el('div', { className: 'notes' });
    this.status = el('p', { className: 'drawing', textContent: 'Drawing the music…', hidden: true });
    this.sheet = el('div', { className: 'sheet' });
    // Range, warnings and "Drawing the music…" are announced as they change.
    const live = el('div', { className: 'live' });
    live.setAttribute('aria-live', 'polite');
    live.append(this.notes, this.status);
    this.panel.append(row, live, this.sheet);
  }

  /** The new part as MusicXML text, or null while it can't be made. */
  get output(): string | null {
    return this.xml;
  }

  get selected(): boolean {
    return this.tab.getAttribute('aria-selected') === 'true';
  }

  /** New source part or source instrument (null: not chosen yet). Resets the octave to the best fit. */
  setSource(src: TabSource | null): void {
    this.src = src;
    this.staves = 1;
    try {
      if (src) this.staves = staffCount(src.part);
    } catch { /* treat as a single staff */ }
    this.staff = this.staves > 1 && !ALL_STAVES_BY_DEFAULT.includes(this.inst.id) ? 1 : 'all';
    this.fillStaves();
    this.refit();
    this.update();
  }

  /** Rebuild the working part for the chosen staff and reset the octave to its best fit. */
  private refit(): void {
    const src = this.src;
    this.work = null;
    this.octave = 0;
    try {
      if (src) this.work = this.staves > 1 && this.staff !== 'all' ? keepStaff(src.part, this.staff) : src.part;
    } catch {
      this.work = null; // update() reports that the part can't be rewritten
    }
    try {
      if (src && this.work) this.octave = bestOctaveShift(this.work, src.from, this.inst);
    } catch { /* no best guess: keep the usual octave */ }
    this.fillOctaves(src ? this.octave : null);
  }

  private fillStaves(): void {
    this.staffLabel.remove();
    this.staffSel.remove();
    if (this.staves < 2) return;
    const opts: [string, string][] = this.staves === 2
      ? [['1', 'Upper staff (right hand)'], ['2', 'Lower staff (left hand)'], ['all', 'Both staves']]
      : [...Array.from({ length: this.staves }, (_, i): [string, string] => [String(i + 1), `Staff ${i + 1}`]), ['all', 'All staves']];
    this.staffSel.replaceChildren(...opts.map(([value, textContent]) => el('option', { value, textContent })));
    this.staffSel.value = String(this.staff);
    this.row.prepend(this.staffLabel, this.staffSel);
  }

  select(on: boolean): void {
    this.tab.setAttribute('aria-selected', String(on));
    this.tab.tabIndex = on ? 0 : -1;
    this.panel.hidden = !on;
    if (on) void this.draw();
  }

  /** Recompute the part and its notices at once, then draw it if this tab is showing. */
  private update(): void {
    this.gen++;
    clearScore(this.sheet); // never leave an old score next to new settings
    this.notes.replaceChildren();
    this.result = null;
    this.xml = null;
    this.previewXml = null;
    this.octaveSel.disabled = !this.src;
    if (!this.src) {
      this.notes.append(el('p', { textContent: 'Choose what the part is written for (above), then the new part appears here.' }));
      return;
    }
    let rangeNote: HTMLElement | null = null;
    try {
      if (this.staves > 1 && this.staff !== 'all' && !this.work) throw new Error('could not keep one staff');
      this.result = transposePart(this.work ?? this.src.part, { from: this.src.from, to: this.inst, octaveShift: this.octave });
      if (this.inst.range) {
        const summary = summarizeRange(outOfRange(this.result.doc, this.inst), this.inst, writtenNotes(this.result.doc).length, this.staves > 1);
        rangeNote = summary
          ? el('p', { className: 'warn', textContent: summary })
          : el('p', { className: 'ok', textContent: `All notes fit the usual ${this.inst.name} range (about).` });
      }
      this.xml = serialize(this.result.doc);
      this.previewXml = serialize(markOutOfRange(this.result.doc, this.inst));
    } catch {
      // Without a finished part and range check, offer nothing rather than a part we can't vouch for.
      this.result = null;
      this.xml = null;
      this.previewXml = null;
      this.notes.append(alert(REWRITE_FAIL));
      return;
    }
    if (rangeNote) this.notes.append(rangeNote);
    for (const k of this.result.respelledKeys) {
      this.notes.append(el('p', {
        className: 'note',
        textContent: `Measure ${k.measure}: written ${k.named ? 'in' : 'with'} ${k.shown} instead of ${k.written}, which sounds the same and is easier to read.`,
      }));
    }
    for (const w of this.result.warnings) this.notes.append(el('p', { className: 'warn', textContent: w }));
    if (this.selected) void this.draw();
  }

  /** Draw the current part; a newer change during drawing replaces it, a failure clears it and says so. */
  private async draw(): Promise<void> {
    if (this.rendering) return; // the loop below picks up the newest gen
    this.rendering = true;
    try {
      while (this.drawnGen !== this.gen && this.previewXml && this.selected) {
        const gen = this.gen;
        this.drawnGen = gen;
        this.status.hidden = false;
        let failed = false;
        try {
          await renderScore(this.sheet, this.previewXml);
        } catch {
          failed = true;
        }
        if (gen !== this.gen) {
          clearScore(this.sheet); // superseded: whatever was drawn is stale
          continue;
        }
        if (failed) {
          clearScore(this.sheet);
          this.notes.append(alert(DRAW_FAIL));
        }
      }
    } finally {
      this.rendering = false;
      this.status.hidden = true;
    }
  }

  private fillOctaves(best: number | null): void {
    this.octaveSel.replaceChildren(...OCTAVES.map(([v, label]) =>
      el('option', { value: String(v), textContent: v === best ? `${label} (best fit)` : label })));
    this.octaveSel.value = String(this.octave);
  }

  destroy(): void {
    this.gen++;
    this.xml = null;
    this.previewXml = null;
    clearScore(this.sheet);
    this.tab.remove();
    this.panel.remove();
  }
}

function alert(text: string): HTMLElement {
  const p = el('p', { className: 'warn', textContent: text });
  p.setAttribute('role', 'alert');
  return p;
}
