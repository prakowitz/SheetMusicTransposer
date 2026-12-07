import { Accidental, Annotation, Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import '../styles/reference.css';
import { INSTRUMENTS, Instrument, getInstrument, partInterval } from '../music/instruments';
import { keyName, planForKey } from '../music/keys';
import { Pitch, describeInterval, intervalFifths, midi, pitchName, spellMidi } from '../music/pitch';
import { asciiName, bestShiftForMidi, inRange, parseNotes, rowAccidentals, soundsText, transposeNotes } from '../music/notes';
import { keyChart, keyChartColumns } from './keychart';

// ---------- small DOM helpers (text only; nothing the user types is ever parsed as HTML)
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { data?: Record<string, string>; attrs?: Record<string, string> } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const { data, attrs, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest);
  if (data) Object.assign(el.dataset, data);
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.filter((k): k is Node | string => !!k));
  return el;
}

const LETTERS = 'CDEFGAB';
const VF_ACC: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: 'n', 1: '#', 2: '##' };
const CONCERT = getInstrument('concert');
const keyShort = (f: number) => keyName(f);
const tonicOf = (f: number) => keyName(f).split(' ')[0];
function keyLabel(f: number): string {
  const n = Math.abs(f);
  const count = f === 0 ? 'no sharps or flats' : `${n} ${f > 0 ? 'sharp' : 'flat'}${n > 1 ? 's' : ''}`;
  return `${keyName(f)} / ${keyName(f, 'minor')} (${count})`;
}
const octaveWords = (s: number) => `${Math.abs(s)} octave${Math.abs(s) > 1 ? 's' : ''}`;
const moveText = (iv: { steps: number; semis: number }, up = 'up', down = 'down') => {
  const d = describeInterval(iv);
  return d.direction === 'none' ? d.text : `${d.text} ${d.direction === 'up' ? up : down}`;
};

// Traditional melodies, written at concert pitch: [name, concert key (fifths), notes].
const EXAMPLES: [string, number, string][] = [
  ['Ode to Joy', -2, 'D4 D4 Eb4 F4 F4 Eb4 D4 C4 Bb3 Bb3 C4 D4 D4 C4 C4'],
  ['Concert B♭ scale', -2, 'Bb3 C4 D4 Eb4 F4 G4 A4 Bb4 A4 G4 F4 Eb4 D4 C4 Bb3'],
  ['Hot Cross Buns', -1, 'A4 G4 F4 A4 G4 F4 F4 F4 F4 F4 G4 G4 G4 G4 A4 G4 F4'],
  ['Chromatic run', -2, 'F4 Gb4 G4 Ab4 A4 Bb4 B4 C5 Db5 D5 Eb5 E5 F5'],
];

// ---------- state (remembered on this device)
interface State { from: string; to: string; key: number; notes: string; shift: number; kb: number }
const STORE = 'bandTransposer';
const S: State = { from: 'tpt', to: 'asax', key: 0, notes: '', shift: 0, kb: 4 };
const isId = (v: unknown): v is string => typeof v === 'string' && INSTRUMENTS.some(i => i.id === v);
const intIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
try {
  const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<State>;
  if (isId(saved.from)) S.from = saved.from;
  if (isId(saved.to)) S.to = saved.to;
  if (intIn(saved.key, -7, 7)) S.key = saved.key;
  if (typeof saved.notes === 'string') S.notes = saved.notes.slice(0, 2000);
  if (intIn(saved.shift, -2, 2)) S.shift = saved.shift;
  if (intIn(saved.kb, 0, 7)) S.kb = saved.kb;
} catch { /* private mode or bad data: start fresh */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch { /* not saved; fine */ } };

// ---------- the music
interface Current { A: Instrument; B: Instrument; src: Pitch[]; bad: string[]; dst: Pitch[]; fifths: number }
function compute(): Current {
  const A = getInstrument(S.from), B = getInstrument(S.to);
  const { notes: src, bad } = parseNotes(S.notes);
  const r = transposeNotes(src, partInterval(A, B, S.shift), S.key);
  return { A, B, src, bad, dst: r.notes, fifths: r.fifths };
}
const bestShift = (notes: Pitch[], A: Instrument, B: Instrument) => bestShiftForMidi(notes.map(midi), A, B);

function loadExample(i: number): void {
  const [, f, text] = EXAMPLES[i];
  const A = getInstrument(S.from);
  const concert = parseNotes(text).notes;
  const r = transposeNotes(concert, partInterval(CONCERT, A, bestShift(concert, CONCERT, A)), f);
  S.key = r.fifths;
  S.notes = r.notes.map(asciiName).join(' ');
  S.shift = bestShift(r.notes, A, getInstrument(S.to));
  fitKb();
  buildKb();
  render();
}
function fitKb(): void {
  const r = getInstrument(S.from).range;
  if (r) S.kb = Math.max(1, Math.min(6, Math.floor((r.low + r.high) / 2 / 12) - 1));
}

// ---------- staff drawing (VexFlow)
function drawStaff(el: HTMLElement, notes: Pitch[], inst: Instrument, f: number): void {
  el.replaceChildren();
  try {
    const W = Math.max(280, el.clientWidth);
    const lead = 70 + Math.abs(f) * 11;
    const per = Math.max(4, Math.floor((W - 30 - lead) / 40));
    const rows: Pitch[][] = [];
    for (let i = 0; i < notes.length; i += per) rows.push(notes.slice(i, i + per));
    if (!rows.length) rows.push([]);
    const RH = 136;
    const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
    renderer.resize(W, rows.length * RH + 8);
    const ctx = renderer.getContext();
    const spec = tonicOf(f).replace('♭', 'b').replace('♯', '#');
    rows.forEach((row, ri) => {
      const st = new Stave(4, ri * RH + 18, W - 10);
      st.addClef(inst.clef).addKeySignature(spec);
      st.setContext(ctx).draw();
      if (!row.length) return;
      const shown = rowAccidentals(row, f); // each row reads as one measure
      const sn = row.map((n, i) => {
        const s = new StaveNote({ clef: inst.clef, keys: [`${LETTERS[n.step].toLowerCase()}${n.alter ? VF_ACC[n.alter] : ''}/${n.octave}`], duration: 'q', auto_stem: true });
        const acc = shown[i];
        if (acc !== null) s.addModifier(new Accidental(VF_ACC[acc]), 0);
        const an = new Annotation(pitchName(n).replace(/-?\d+$/, ''));
        an.setFont('Arial', 11);
        an.setVerticalJustification(Annotation.VerticalJustify.BOTTOM);
        s.addModifier(an, 0);
        if (!inRange(n, inst)) s.setStyle({ fillStyle: '#c4122f', strokeStyle: '#c4122f' });
        return s;
      });
      const v = new Voice({ num_beats: sn.length, beat_value: 4 }).setMode(Voice.Mode.SOFT);
      v.addTickables(sn);
      new Formatter().joinVoices([v]).format([v], Math.max(60, Math.min(st.getNoteEndX() - st.getNoteStartX() - 16, row.length * 44)));
      v.draw(ctx, st);
    });
  } catch {
    el.replaceChildren(h('p', { className: 'fallback', textContent: notes.map(pitchName).join('  ') || 'No notes' }));
  }
}

// ---------- sound
let ac: AudioContext | null = null;
let live: OscillatorNode[] = [];
let playing: HTMLButtonElement | null = null;
const resetPlay = () => { if (playing) playing.textContent = 'Play'; playing = null; };
function stopAll(): void {
  for (const o of live) { try { o.stop(); } catch { /* already stopped */ } }
  live = [];
}
/** Play written notes as the instrument sounds them; returns how long it takes (ms). */
function playNotes(notes: Pitch[], inst: Instrument): number {
  stopAll();
  ac ??= new AudioContext();
  void ac.resume();
  let t = ac.currentTime + 0.05;
  const d = 0.42;
  for (const n of notes) {
    const m = midi(n) + inst.transpose.semis;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * 2 ** ((m - 69) / 12);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + d * 0.95);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + d);
    live.push(o);
    t += d;
  }
  return (t - ac.currentTime) * 1000 + 100;
}
let playTimer = 0;
function togglePlay(btn: HTMLButtonElement, notes: Pitch[], inst: Instrument): void {
  const wasThis = playing === btn;
  stopAll();
  resetPlay();
  clearTimeout(playTimer);
  if (wasThis || !notes.length) return;
  try {
    const ms = playNotes(notes, inst);
    playing = btn;
    btn.textContent = 'Stop';
    playTimer = window.setTimeout(resetPlay, ms);
  } catch {
    btn.textContent = 'No sound';
  }
}

// ---------- render
let cur: Current = compute();
let staffWidth = 0;
function drawStaves(): void {
  staffWidth = $('srcS').clientWidth;
  drawStaff($('srcS'), cur.src, cur.A, S.key);
  drawStaff($('dstS'), cur.dst, cur.B, cur.fifths);
}

function render(): void {
  cur = compute();
  const { A, B, src, bad, dst, fifths } = cur;
  const f = S.key;
  const iv = partInterval(A, B, S.shift);
  const concertF = planForKey(partInterval(A, CONCERT, 0), f).fifths;
  $<HTMLSelectElement>('from').value = S.from;
  $<HTMLSelectElement>('to').value = S.to;
  $<HTMLSelectElement>('key').value = String(f);
  const notesBox = $<HTMLTextAreaElement>('notes');
  if (document.activeElement !== notesBox) notesBox.value = S.notes;
  for (const b of $('seg').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.s) === S.shift));
  resetPlay();
  stopAll();
  $('copy').textContent = 'Copy notes';
  $('copyMsg').textContent = '';

  $('srcT').replaceChildren(A.name, h('span', { textContent: `original part, ${keyShort(f)}` }));
  $('dstT').replaceChildren(B.name, h('span', { textContent: `new part, ${keyShort(fifths)}` }));
  const shiftNote = S.shift === 0 ? '' : ` The new part sounds ${octaveWords(S.shift)} ${S.shift > 0 ? 'higher' : 'lower'} than the original.`;
  $('mid').replaceChildren(
    h('b', { textContent: `Both sound in concert ${keyShort(concertF)}.` }),
    h('span', { textContent: (src.length ? `Written notes move ${moveText(iv)}.` : 'Add some notes to see them transposed.') + shiftNote }),
  );
  drawStaves();

  const outN = dst.filter(n => !inRange(n, B)).length;
  const bs = bestShift(src, A, B);
  const msgs: Node[] = [];
  if (bad.length) msgs.push(h('p', { className: 'warn', textContent: `Could not read: ${bad.join(', ')}.` }));
  if (outN) {
    msgs.push(h('p', { className: 'warn' },
      `${outN} note${outN > 1 ? 's are' : ' is'} outside the usual ${B.name} range.`,
      bs !== S.shift && h('button', { type: 'button', id: 'fit', textContent: `Move to ${bs === 0 ? 'the same octave' : `${octaveWords(bs)} ${bs > 0 ? 'up' : 'down'}`}` }),
    ));
  } else if (src.length && B.range) msgs.push(h('p', { className: 'ok', textContent: `All notes fit the usual ${B.name} range.` }));
  $('warn').replaceChildren(...msgs);
  $('segHint').textContent = S.shift === 0 ? 'Same sounding pitch as the original.' : `Sounds ${octaveWords(S.shift)} ${S.shift > 0 ? 'higher' : 'lower'} than the original.`;
  $('kbLab').textContent = `C${S.kb} to B${S.kb + 1}`;

  // How this one works
  const rawKey = f + intervalFifths(iv);
  const respelled = rawKey !== fifths;
  const fd = fifths - f;
  const how = (I: Instrument) => {
    const d = describeInterval(I.transpose);
    return `A ${I.name} ${d.direction === 'none' ? 'sounds exactly as written.' : `sounds ${d.text} ${d.direction === 'up' ? 'higher' : 'lower'} than its written note.`}`;
  };
  const mv = describeInterval(iv);
  $('howT').textContent = `${A.name} to ${B.name}: ${mv.direction === 'none' ? 'no change' : `move every note ${moveText(iv)}`}`;
  $('howP').replaceChildren(
    h('p', { textContent: `${how(A)} ${how(B)}` }),
    h('p', {
      textContent: `To make the two sound alike, the new part is written ${mv.direction === 'none' ? 'on the same notes' : moveText(iv, 'higher', 'lower')}, and its key signature moves from ${keyLabel(f)} to ${keyLabel(fifths)}.`
        + (respelled ? ` Strictly that key would be ${keyName(rawKey)}, but it is written as ${keyName(fifths)}, which sounds the same and is far easier to read.` : '')
        + (!respelled && fd !== 0 ? ` That is ${Math.abs(fd)} more ${fd > 0 ? 'sharp' : 'flat'}${Math.abs(fd) > 1 ? 's' : ''} (or fewer of the other kind).` : ''),
    }),
  );
  const steps: [string, string][] = [
    ['1. Find the concert pitch', `Concert pitch is what a piano or flute would play. The original part sounds in concert ${keyShort(concertF)}.`],
    ['2. Move each note by the same interval', 'Letter names move by the same number of steps, then sharps or flats fix the exact pitch.'],
    ['3. Rewrite the key signature', 'The key moves by the same interval, so the sharps and flats change with it.'],
  ];
  const first = src.slice(0, 3).map((n, i) => h('b', { textContent: `${pitchName(n)} becomes ${pitchName(dst[i])}` }));
  $('steps').replaceChildren(
    ...steps.map(([t, p]) => h('li', {}, h('b', { textContent: t }), p)),
    ...(first.length ? [h('li', {}, h('b', { textContent: 'In this part' }), h('span', { className: 'eg' }, ...first))] : []),
  );

  // Every instrument
  $<HTMLTableElement>('tbl').tBodies[0].replaceChildren(...INSTRUMENTS.map(I => {
    const sh = bestShift(src, A, I);
    const c = transposeNotes(src, partInterval(A, I, sh), f);
    const nt = c.notes.slice(0, 12).map(pitchName).join(' ') + (c.notes.length > 12 ? ' …' : '');
    const td = (label: string, kid: Kid, cls = '') => h('td', { className: cls, data: { l: label } }, kid);
    return h('tr', { className: I.id === S.to ? 'cur' : '' },
      td('Instrument', h('button', { type: 'button', textContent: I.name, data: { to: I.id, sh: String(sh) } })),
      td('Sounds', soundsText(I)),
      td('Written key', keyShort(c.fifths), 'nw'),
      td('Octave', sh === 0 ? 'Same' : `${Math.abs(sh)} ${sh > 0 ? 'up' : 'down'}`, 'nw'),
      td('Written notes', nt, 'n'),
    );
  }));
  save();
}

// ---------- piano keyboard
const NAT = [0, 2, 4, 5, 7, 9, 11];
function buildKb(): void {
  const whites: HTMLButtonElement[] = [], blacks: HTMLButtonElement[] = [];
  const bw = (100 / 14) * 0.62;
  for (let o = 0; o < 2; o++) for (let i = 0; i < 7; i++) {
    const oc = S.kb + o, m = 12 * (oc + 1) + NAT[i];
    whites.push(h('button', { type: 'button', className: 'w', textContent: i === 0 ? `C${oc}` : '', data: { m: String(m) }, attrs: { 'aria-label': `${LETTERS[i]}${oc}` } }));
    if ([0, 1, 3, 4, 5].includes(i)) {
      const b = h('button', { type: 'button', className: 'b', data: { m: String(m + 1) }, attrs: { 'aria-label': `${LETTERS[i]}♯${oc}` } });
      b.style.left = `${((o * 7 + i + 1) / 14) * 100 - bw / 2}%`;
      b.style.width = `${bw}%`;
      blacks.push(b);
    }
  }
  $('kb').replaceChildren(...whites, ...blacks);
}

// ---------- copy
async function copyNotes(btn: HTMLElement): Promise<void> {
  const text = `${cur.B.name} (${keyShort(cur.fifths)}): ${cur.dst.map(pitchName).join(' ')}`;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied';
    $('copyMsg').textContent = '';
  } catch {
    btn.textContent = 'Copy failed';
    $('copyMsg').textContent = `Couldn't copy. Select these notes and copy them yourself: ${text}`;
  }
}

// ---------- key chart
function buildKeyChart(): void {
  const chart = keyChart();
  const cols = keyChartColumns();
  const title = (keys: string[]) => {
    const j = keys.indexOf('C major');
    const t = chart[j].concert.split(' ')[0];
    return t === 'C' ? 'C instruments (concert pitch)' : `${t} instruments`;
  };
  const thead = h('thead', {}, h('tr', {},
    h('th', { scope: 'col', textContent: 'Concert key' }),
    ...cols.map(c => h('th', { scope: 'col' }, title(c.keys), h('span', { className: 'kc-names', textContent: c.ids.map(id => getInstrument(id).name).join(', ') }))),
  ));
  const tbody = h('tbody', {}, ...chart.map((r, j) => h('tr', {},
    h('th', { scope: 'row', textContent: r.concert }),
    ...cols.map(c => h('td', { textContent: c.keys[j] })),
  )));
  $('kcTable').replaceChildren(thead, tbody);
}
function printKeyChart(): void {
  let style = document.getElementById('keychart-page');
  if (!style) {
    style = h('style', { id: 'keychart-page', textContent: '@media print{@page{size:landscape;margin:12mm}}' });
    document.head.append(style);
  }
  document.documentElement.classList.add('print-keychart');
  window.print();
}
function donePrinting(): void {
  if (!document.documentElement.classList.contains('print-keychart')) return;
  document.documentElement.classList.remove('print-keychart');
  document.getElementById('keychart-page')?.remove();
}
addEventListener('afterprint', donePrinting);
matchMedia('print').addEventListener('change', e => { if (!e.matches) donePrinting(); });

// ---------- set up
const opts = () => INSTRUMENTS.map(i => h('option', { value: i.id, textContent: i.name }));
$('from').replaceChildren(...opts());
$('to').replaceChildren(...opts());
$('key').replaceChildren(...Array.from({ length: 15 }, (_, i) => h('option', { value: String(i - 7), textContent: keyLabel(i - 7) })));
$('seg').replaceChildren(...[-2, -1, 0, 1, 2].map(s => h('button', { type: 'button', textContent: s > 0 ? `+${s}` : s === 0 ? 'Same' : `−${-s}`, data: { s: String(s) }, attrs: { 'aria-pressed': 'false' } })));
$('ex').replaceChildren(...EXAMPLES.map((e, i) => h('button', { type: 'button', textContent: e[0], data: { i: String(i) } })));

$('from').addEventListener('change', e => { S.from = (e.target as HTMLSelectElement).value; fitKb(); buildKb(); render(); });
$('to').addEventListener('change', e => {
  S.to = (e.target as HTMLSelectElement).value;
  S.shift = bestShift(parseNotes(S.notes).notes, getInstrument(S.from), getInstrument(S.to));
  render();
});
$('swap').addEventListener('click', () => {
  S.notes = cur.dst.map(asciiName).join(' ');
  S.key = cur.fifths;
  [S.from, S.to] = [S.to, S.from];
  S.shift = 0;
  fitKb(); buildKb(); render();
});
$('key').addEventListener('change', e => { S.key = Number((e.target as HTMLSelectElement).value); render(); });
$('notes').addEventListener('input', e => { S.notes = (e.target as HTMLTextAreaElement).value.slice(0, 2000); render(); });
$('seg').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) { S.shift = Number(b.dataset.s); render(); }
});
$('ex').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) loadExample(Number(b.dataset.i));
});
$('kb').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  const n = spellMidi(Number(b.dataset.m), S.key);
  S.notes = `${S.notes.trim()} ${asciiName(n)}`.trim();
  $<HTMLTextAreaElement>('notes').value = S.notes;
  render();
  try { playNotes([n], getInstrument(S.from)); } catch { /* no sound available */ }
});
$('kbL').addEventListener('click', () => { S.kb = Math.max(0, S.kb - 1); buildKb(); render(); });
$('kbR').addEventListener('click', () => { S.kb = Math.min(7, S.kb + 1); buildKb(); render(); });
$('undo').addEventListener('click', () => { S.notes = S.notes.trim().split(/\s+/).slice(0, -1).join(' '); $<HTMLTextAreaElement>('notes').value = S.notes; render(); });
$('clear').addEventListener('click', () => { S.notes = ''; $<HTMLTextAreaElement>('notes').value = ''; render(); });
$('printChart').addEventListener('click', printKeyChart);
document.querySelector('main')!.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  if (b.dataset.play) togglePlay(b, b.dataset.play === 'src' ? cur.src : cur.dst, b.dataset.play === 'src' ? cur.A : cur.B);
  else if (b.id === 'fit') { S.shift = bestShift(cur.src, cur.A, cur.B); render(); }
  else if (b.id === 'copy') void copyNotes(b);
  else if (b.dataset.to) {
    S.to = b.dataset.to;
    S.shift = Number(b.dataset.sh);
    render();
    document.querySelector('.converter .sheet')!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
});
new ResizeObserver(() => { if ($('srcS').clientWidth !== staffWidth) drawStaves(); }).observe($('srcS'));

buildKeyChart();
if (!S.notes) loadExample(0);
else { buildKb(); render(); }
