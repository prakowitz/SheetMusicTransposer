import './shell';
import { INSTRUMENTS, getInstrument, type Instrument } from '../music/instruments';
import { loadMusicXml, LoadError } from '../musicxml/load';
import { listParts, extractPart, type PartInfo } from '../musicxml/parts';
import { partFileName, zipFileName, zipParts, downloadBlob } from '../musicxml/save';
import { TargetTab, type TabSource } from './home-tab';
import { printParts, type Paper } from './print';

const FAMILIES: [string, string[]][] = [
  ['Woodwinds', ['picc', 'flute', 'oboe', 'bsn', 'ebcl', 'cl', 'acl', 'bcl', 'cacl', 'cbcl', 'ssax', 'asax', 'tsax', 'bsax']],
  ['Brass', ['tpt', 'cornet', 'flug', 'hn', 'mello', 'ebhn', 'tbn', 'btc', 'euph', 'tuba']],
  ['Percussion', ['bells', 'xylo', 'marimba', 'timp']],
  ['Other', ['sbass']],
  ['Concert pitch', ['concert']],
];
const APPS: Record<string, string> = {
  mscz: 'MuseScore', mscx: 'MuseScore', musx: 'Finale', mus: 'Finale', sib: 'Sibelius', dorico: 'Dorico', ptb: 'Power Tab',
};
const STORE_KEY = 'bt:targets';
const MAX_BYTES = 20 * 1024 * 1024;
const narrow = matchMedia('(max-width: 600px)');
const PAPER_KEY = 'bt:paper';
const PICK = "We couldn't tell; please pick.";
const LETTER_LANGS = ['en-US', 'en-CA', 'es-MX', 'fr-CA'];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fileInput = $<HTMLInputElement>('file');
const drop = $('drop');
const errorBox = $('load-error');
const setup = $('setup');
const fileName = $('file-name');
const partSel = $<HTMLSelectElement>('part');
const fromSel = $<HTMLSelectElement>('from');
const fromNote = $('from-note');
const targetsBox = $('targets');
const jumpLink = $('jump');
const tabsBox = $('results');
const tablist = $('tablist');
const panels = $('panels');
const paperSel = $<HTMLSelectElement>('paper');
const printOne = $<HTMLButtonElement>('print-one');
const printAll = $<HTMLButtonElement>('print-all');
const downloadOne = $<HTMLButtonElement>('download-one');
const downloadAll = $<HTMLButtonElement>('download-all');
const outputStatus = $('output-status');

const state = {
  doc: null as Document | null,
  parts: [] as PartInfo[],
  source: null as Document | null, // the chosen part on its own
  sourceInfo: null as PartInfo | null, // the part `source` was taken from
  from: null as Instrument | null,
  tabs: [] as TargetTab[],
};
if (import.meta.env.DEV) (window as unknown as { __bt: typeof state }).__bt = state;

export function loadErrorMessage(name: string, e: unknown): string {
  const kind = e instanceof LoadError ? e.kind : 'not-musicxml';
  switch (kind) {
    case 'native-format': {
      const ext = (name.toLowerCase().match(/\.([a-z0-9]+)$/) ?? [])[1] ?? '';
      const app = APPS[ext] ?? 'notation app';
      return `This looks like a ${app} file. Export it as MusicXML first (see Help → Exporting MusicXML), then upload that.`;
    }
    case 'pdf-or-image':
      return 'Reading PDFs and photos is coming soon. For now, you can convert it to MusicXML for free; see Help → Have a PDF?';
    case 'timewise':
      return 'This MusicXML file uses an unusual layout (timewise). Re-export it from your notation app as standard MusicXML.';
    case 'too-large':
      return 'This file is over 20 MB. Try exporting just the part you need.';
    default:
      return "This file isn't MusicXML, or it's damaged. Try exporting it again.";
  }
}

/** Which phrase of a load error message links to the Help page, and where. */
export function loadErrorLink(e: unknown): { label: string; href: string } | null {
  const kind = e instanceof LoadError ? e.kind : null;
  if (kind === 'native-format') return { label: 'Help → Exporting MusicXML', href: 'help.html#export' };
  if (kind === 'pdf-or-image') return { label: 'Help → Have a PDF?', href: 'help.html#pdf' };
  return null;
}

function showError(text: string | null, link: { label: string; href: string } | null = null): void {
  errorBox.textContent = '';
  const at = text && link ? text.indexOf(link.label) : -1;
  if (text && link && at >= 0) {
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    errorBox.append(text.slice(0, at), a, text.slice(at + link.label.length));
  } else {
    errorBox.textContent = text ?? '';
  }
  errorBox.hidden = !text;
}

// ---- Loading a file ----

let loadSeq = 0;
async function openFile(file: File): Promise<void> {
  const seq = ++loadSeq;
  clearFile();
  if (file.size > MAX_BYTES) {
    showError(loadErrorMessage(file.name, new LoadError('too-large')));
    return;
  }
  let doc: Document;
  try {
    doc = await loadMusicXml(file.name, await file.arrayBuffer());
  } catch (e) {
    if (seq === loadSeq) showError(loadErrorMessage(file.name, e), loadErrorLink(e));
    return;
  }
  if (seq !== loadSeq) return;
  try {
    showFile(file.name, doc);
  } catch {
    // Read as XML, but something inside trips us up: say so instead of failing silently.
    clearFile();
    showError(loadErrorMessage(file.name, null));
  }
}

function showFile(name: string, doc: Document): void {
  const parts = listParts(doc);
  if (!parts.some(p => p.pitched)) {
    showError('This file has no parts with notes to rewrite.');
    return;
  }
  state.doc = doc;
  state.parts = parts;
  fileName.textContent = name;
  partSel.replaceChildren(...parts.map((p, i) => {
    const name = p.name || `Part ${i + 1}`;
    return Object.assign(document.createElement('option'), {
      value: p.id,
      textContent: p.pitched ? name : `${name} (percussion, nothing to transpose)`,
      disabled: !p.pitched,
    });
  }));
  partSel.value = parts.find(p => p.pitched)!.id;
  setup.hidden = false;
  choosePart();
  syncTabs();
}

/** Forget the current file: no settings, tabs or score from it stay on screen. */
function clearFile(): void {
  showError(null);
  state.doc = null;
  state.parts = [];
  state.source = null;
  state.sourceInfo = null;
  state.from = null;
  setup.hidden = true;
  syncTabs();
}

function choosePart(): void {
  const info = state.parts.find(p => p.id === partSel.value);
  if (!state.doc || !info) return;
  state.source = extractPart(state.doc, info.id);
  state.sourceInfo = info;
  fromSel.querySelector('option[value=""]')?.remove();
  const disagree = info.mismatch ? " The part's name and its transposition don't agree. Please check." : '';
  if (info.detected) {
    fromSel.value = info.detected.id;
    fromNote.textContent = (info.mismatch ? '(our best guess from the file)' : '(our best guess from the file; change it if it’s wrong)') + disagree;
  } else {
    fromSel.prepend(Object.assign(document.createElement('option'), { value: '', textContent: 'Pick one…' }));
    fromSel.value = '';
    fromNote.textContent = PICK + disagree;
  }
  fromNote.classList.toggle('mismatch', info.mismatch);
  chooseFrom();
}

function chooseFrom(): void {
  state.from = fromSel.value ? getInstrument(fromSel.value) : null;
  if (state.from) {
    fromSel.querySelector('option[value=""]')?.remove();
    if (fromNote.textContent?.startsWith(PICK)) fromNote.textContent = fromNote.textContent.slice(PICK.length).trim();
  }
  const src = currentSource();
  for (const t of state.tabs) t.setSource(src);
}

/** A new part picked: if it can't be taken out of the score, show nothing from the old one. */
function onPartChange(): void {
  try {
    choosePart();
    showError(null);
  } catch {
    state.source = null;
    state.sourceInfo = null;
    for (const t of state.tabs) t.setSource(null);
    showError("We couldn't read this part. Try another part, or export the file again.");
  }
}

const currentSource = (): TabSource | null =>
  state.source && state.from ? { part: state.source, from: state.from } : null;

// ---- Targets and tabs ----

function tickedIds(): string[] {
  return Array.from(targetsBox.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')).map(c => c.value);
}

/** Make the tabs match the ticked targets (none while no file is loaded). */
function syncTabs(): void {
  const want = state.doc ? tickedIds() : [];
  const selectedId = state.tabs.find(t => t.selected)?.inst.id;
  for (const t of state.tabs.filter(t => !want.includes(t.inst.id))) t.destroy();
  const kept = state.tabs.filter(t => want.includes(t.inst.id));
  const order = INSTRUMENTS.map(i => i.id).filter(id => want.includes(id));
  state.tabs = order.map(id => kept.find(t => t.inst.id === id) ?? newTab(getInstrument(id)));
  tablist.replaceChildren(...state.tabs.map(t => t.tab));
  panels.replaceChildren(...state.tabs.map(t => t.panel));
  tabsBox.hidden = state.tabs.length === 0;
  jumpLink.hidden = state.tabs.length === 0; // CSS shows it on narrow screens only
  printAll.hidden = downloadAll.hidden = state.tabs.length < 2;
  outputStatus.textContent = '';
  const keep = state.tabs.find(t => t.inst.id === selectedId);
  if (keep) return;
  // The selected tab was removed (or there was none): select its neighbour, or the first.
  const oldIndex = selectedId ? INSTRUMENTS.findIndex(i => i.id === selectedId) : -1;
  const next = state.tabs.find(t => INSTRUMENTS.indexOf(t.inst) > oldIndex) ?? state.tabs[state.tabs.length - 1] ?? state.tabs[0];
  if (next) selectTab(next, false);
}

function newTab(inst: Instrument): TargetTab {
  const t = new TargetTab(inst);
  t.tab.addEventListener('click', () => selectTab(t, true));
  t.tab.addEventListener('keydown', e => {
    const i = state.tabs.indexOf(t);
    const n = state.tabs.length;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    selectTab(state.tabs[(to + n) % n], true);
  });
  t.setSource(currentSource());
  return t;
}

function selectTab(t: TargetTab, focus: boolean): void {
  for (const o of state.tabs) if (o !== t) o.select(false);
  t.select(true);
  if (focus) t.tab.focus();
}

function buildTargets(): void {
  let saved: string[] = [];
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    if (Array.isArray(v)) saved = v.filter(x => typeof x === 'string');
  } catch { /* ignore bad or blocked storage */ }
  for (const [family, ids] of FAMILIES) {
    // A fold-up group: open on wide screens, closed on phones so the new parts aren't pushed far down.
    const fs = Object.assign(document.createElement('details'), { className: 'family', open: !narrow.matches });
    const summary = document.createElement('summary');
    summary.append(family, Object.assign(document.createElement('span'), { className: 'count' }));
    fs.append(summary);
    for (const id of ids) {
      const inst = getInstrument(id);
      const label = document.createElement('label');
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: id, checked: saved.includes(id) });
      label.append(box, ' ', inst.name);
      fs.append(label);
    }
    targetsBox.insertBefore(fs, jumpLink);
  }
  updateCounts();
  targetsBox.addEventListener('change', () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(tickedIds())); } catch { /* storage blocked */ }
    updateCounts();
    syncTabs();
  });
}

/** Each family's heading says how many of its instruments are ticked, so a closed group still shows it. */
function updateCounts(): void {
  for (const d of targetsBox.querySelectorAll('details')) {
    const n = d.querySelectorAll('input:checked').length;
    d.querySelector('.count')!.textContent = n ? ` (${n} ticked)` : '';
  }
}

function buildFromSelect(): void {
  for (const [family, ids] of FAMILIES) {
    const g = Object.assign(document.createElement('optgroup'), { label: family });
    for (const id of ids) g.append(Object.assign(document.createElement('option'), { value: id, textContent: getInstrument(id).name }));
    fromSel.append(g);
  }
}

// ---- Print and download ----

/** The score's title: work title, else movement title, else ''. */
function scoreTitle(): string {
  const doc = state.doc;
  const t = (tag: string) => (doc?.getElementsByTagName(tag)[0]?.textContent ?? '').trim();
  return t('work-title') || t('movement-title');
}

/** The tabs to print or download; null (and a message) if one of them has no part yet. */
function readyTabs(all: boolean): TargetTab[] | null {
  const tabs = all ? state.tabs : state.tabs.filter(t => t.selected);
  if (tabs.length === 0 || tabs.some(t => !t.output)) {
    outputStatus.textContent = all
      ? "Some of the new parts aren't ready yet. Check the tabs above for a message."
      : "This part isn't ready yet. Check the message above.";
    return null;
  }
  outputStatus.textContent = '';
  return tabs;
}

let printing = false; // one print at a time
async function print(all: boolean): Promise<void> {
  if (printing) return;
  const tabs = readyTabs(all);
  if (!tabs) return;
  const title = scoreTitle() || 'Untitled';
  const original = state.sourceInfo?.name || state.from?.name || '';
  printing = true;
  printOne.disabled = printAll.disabled = true;
  outputStatus.textContent = 'Getting the pages ready…';
  try {
    await printParts(tabs.map(t => ({
      title: original ? `${title}: ${t.inst.name} (from ${original})` : `${title}: ${t.inst.name}`,
      xml: t.output!,
    })), paperSel.value as Paper);
    outputStatus.textContent = '';
  } catch {
    outputStatus.textContent = "We couldn't get the pages ready to print. Try downloading the part instead.";
  } finally {
    printing = false;
    printOne.disabled = printAll.disabled = false;
  }
}

async function download(all: boolean): Promise<void> {
  const tabs = readyTabs(all);
  if (!tabs) return;
  const title = scoreTitle();
  const files = tabs.map(t => ({ name: partFileName(title, t.inst), xml: t.output! }));
  if (!all) {
    downloadBlob(new Blob([files[0].xml], { type: 'application/vnd.recordare.musicxml+xml' }), files[0].name);
    return;
  }
  downloadBlob(await zipParts(files), zipFileName(title));
}

function setupPaper(): void {
  let saved: string | null = null;
  try { saved = localStorage.getItem(PAPER_KEY); } catch { /* storage blocked */ }
  paperSel.value = saved === 'Letter' || saved === 'A4' ? saved : LETTER_LANGS.includes(navigator.language) ? 'Letter' : 'A4';
  paperSel.addEventListener('change', () => {
    try { localStorage.setItem(PAPER_KEY, paperSel.value); } catch { /* storage blocked */ }
  });
}

// ---- Wiring ----

setupPaper();
printOne.addEventListener('click', () => void print(false));
printAll.addEventListener('click', () => void print(true));
downloadOne.addEventListener('click', () => void download(false));
downloadAll.addEventListener('click', () => void download(true));

buildFromSelect();
buildTargets();
partSel.addEventListener('change', onPartChange);
fromSel.addEventListener('change', chooseFrom);
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (f) void openFile(f);
  fileInput.value = ''; // choosing the same file again still loads it
});
// A file dropped just outside the drop zone would otherwise replace the page.
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());
drop.addEventListener('dragover', e => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('over');
  const f = e.dataTransfer?.files[0];
  if (f) void openFile(f);
});
