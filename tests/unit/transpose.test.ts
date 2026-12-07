import { test, expect } from 'vitest';
import { transposePart, TransposeOptions } from '../../src/musicxml/transpose';
import { extractPart } from '../../src/musicxml/parts';
import { load, I, notes, keys, text, clefs, harmonyRoots, notesInMeasure } from './helpers';

const opts: TransposeOptions = { from: I('tpt'), to: I('asax'), octaveShift: 0 };
const fluteToAlto: TransposeOptions = { from: I('flute'), to: I('asax'), octaveShift: 0 };
const serialize = (d: Document) => new XMLSerializer().serializeToString(d);
const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

test('trumpet → alto sax: notes up a 5th, key C → G, transpose element updated', async () => {
  const r = transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: 0 });
  expect(notes(r.doc).slice(0, 4)).toEqual(['B4', 'B4', 'C5', 'D5']);
  expect(keys(r.doc)).toEqual([1]);
  expect(text(r.doc, 'transpose diatonic')).toBe('-5');
  expect(text(r.doc, 'transpose chromatic')).toBe('-9');
  expect(r.doc.querySelector('transpose octave-change')).toBeNull();
  expect(text(r.doc, 'part-name')).toBe('E♭ Alto Sax (from Trumpet in B♭)');
  expect(r.respelledKeys).toEqual([]);
  expect(r.warnings).toEqual([]);
});

test('input is not mutated', async () => {
  const d = await load('trumpet-ode.musicxml');
  const before = serialize(d);
  const r = transposePart(d, opts);
  expect(serialize(d)).toBe(before);
  expect(r.doc).not.toBe(d);
});

test('mid-piece key change respells only that section', async () => {
  const r = transposePart(await load('key-change.musicxml'), { from: I('flute'), to: I('asax'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([0, -5]); // C major, then D♭ major (not C♯)
  expect(r.respelledKeys).toEqual([{ measure: '5', written: 'C♯ major', shown: 'D♭ major', named: true }]);
  expect(notesInMeasure(r.doc, '6')).toContain('F5'); // G♯4 concert → E♯5, respelled F5 in D♭ major
  expect(notesInMeasure(r.doc, '1')).toEqual(['C5', 'E5', 'F5', 'A5']); // E♭ section: up a major 6th
  expect(notesInMeasure(r.doc, '5')).toEqual(['D♭5', 'E♭5', 'F5', 'G♭5']); // E F♯ G♯ A in D♭ spelling
  expect(r.doc.querySelector('measure[number="5"] key cancel')!.textContent).toBe('0'); // cancels the previous written key
});

test('chord symbols move', async () => {
  const r = transposePart(await load('key-change.musicxml'), fluteToAlto);
  expect(harmonyRoots(r.doc)[0]).toBe('C'); // concert E♭ → C
  expect(harmonyRoots(r.doc)[1]).toBe('F'); // concert A♭ → F
  expect(text(r.doc, 'harmony bass bass-step')).toBe('A'); // A♭/C → F/A
  expect(r.doc.querySelector('harmony bass bass-alter')).toBeNull();
  expect(r.doc.querySelector('harmony root root-alter')).toBeNull();
});

test('clefs are decided per clef: multi-clef targets keep what is written', async () => {
  const tp = await load('trombone-tenor.musicxml');
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('btc'), octaveShift: 0 }).doc)).toEqual(['G2', 'G2']);
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('euph'), octaveShift: 0 }).doc)).toEqual(['F4', 'C4']);
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('concert'), octaveShift: 0 }).doc)).toEqual(['F4', 'C4']);
});

/** A one-part score whose measures each start with the given clef (sign+line, e.g. 'F4'). */
const clefPart = (name: string, clefList: string[], extra = '') => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>${name}</part-name></score-part></part-list>
  <part id="P1">${clefList.map((c, i) => `<measure number="${i + 1}"><attributes>${i === 0 ? '<divisions>1</divisions><key><fifths>0</fifths></key>' : ''}<clef><sign>${c[0]}</sign><line>${c[1]}</line>${c.length > 2 ? '<clef-octave-change>-1</clef-octave-change>' : ''}</clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>
    <note><rest/><duration>2</duration></note>${extra}</measure>`).join('')}</part>
</score-partwise>`);

test('a horn part with a bass-clef passage, for alto sax, is all treble clef', () => {
  const r = transposePart(clefPart('Horn in F', ['G2', 'F4', 'G2']), { from: I('hn'), to: I('asax'), octaveShift: 0 });
  expect(clefs(r.doc)).toEqual(['G2', 'G2', 'G2']);
});

test('a concert-pitch part in bass clef, for flute, is in treble clef', () => {
  const r = transposePart(clefPart('Piano', ['F4']), { from: I('concert'), to: I('flute'), octaveShift: 0 });
  expect(clefs(r.doc)).toEqual(['G2']);
});

test('a trumpet part for tuba or string bass is in bass clef', () => {
  expect(clefs(transposePart(clefPart('Trumpet', ['G2', 'G2']), { from: I('tpt'), to: I('tuba'), octaveShift: 0 }).doc)).toEqual(['F4', 'F4']);
  expect(clefs(transposePart(clefPart('Trumpet', ['G2']), { from: I('tpt'), to: I('sbass'), octaveShift: 0 }).doc)).toEqual(['F4']);
  expect(clefs(transposePart(clefPart('Trumpet', ['G2']), { from: I('tpt'), to: I('timp'), octaveShift: 0 }).doc)).toEqual(['F4']);
});

test('trombone, euphonium and bassoon targets lose treble clef; concert and marimba keep it', () => {
  const two = ['G2', 'G2'];
  for (const id of ['tbn', 'euph', 'bsn']) {
    expect(clefs(transposePart(clefPart('Flute', two), { from: I('flute'), to: I(id), octaveShift: 0 }).doc), id).toEqual(['F4', 'F4']);
  }
  for (const id of ['concert', 'marimba']) {
    expect(clefs(transposePart(clefPart('Flute', two), { from: I('flute'), to: I(id), octaveShift: 0 }).doc), id).toEqual(two);
  }
  // F and C (tenor) clefs stay as written.
  expect(clefs(transposePart(clefPart('Trombone', ['F4', 'C4']), { from: I('tbn'), to: I('euph'), octaveShift: 0 }).doc)).toEqual(['F4', 'C4']);
  // A rest placed for the old treble clef loses its display position.
  const rest = '<note><rest><display-step>B</display-step><display-octave>4</display-octave></rest><duration>0</duration></note>';
  expect(transposePart(clefPart('Flute', ['G2'], rest), { from: I('flute'), to: I('tbn'), octaveShift: 0 }).doc.querySelector('display-step')).toBeNull();
});

test('a treble-clef part already in treble keeps its rest positions; a changed clef drops them', () => {
  const rest = '<note><rest><display-step>B</display-step><display-octave>4</display-octave></rest><duration>0</duration></note>';
  const same = transposePart(clefPart('Trumpet', ['G2'], rest), { from: I('tpt'), to: I('asax'), octaveShift: 0 }).doc;
  expect(same.querySelector('display-step')).not.toBeNull();
  const changed = transposePart(clefPart('Trumpet', ['G2'], rest), { from: I('tpt'), to: I('tuba'), octaveShift: 0 }).doc;
  expect(changed.querySelector('display-step')).toBeNull();
  expect(changed.querySelector('display-octave')).toBeNull();
});

test('a tenor-sax clef with an octave mark is kept; a replaced clef loses it', () => {
  expect(clefs(transposePart(clefPart('Tenor Sax', ['G28']), { from: I('tsax'), to: I('asax'), octaveShift: 0 }).doc)).toEqual(['G2']);
  expect(transposePart(clefPart('Tenor Sax', ['G28']), { from: I('tsax'), to: I('asax'), octaveShift: 0 }).doc.querySelector('clef-octave-change')).not.toBeNull();
  expect(transposePart(clefPart('Tuba', ['F48']), { from: I('tuba'), to: I('asax'), octaveShift: 0 }).doc.querySelector('clef-octave-change')).toBeNull();
});

test('octave shift', async () => {
  expect(notes(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: -1 }).doc)[0]).toBe('B3');
});

test('unpitched and rests untouched', async () => {
  const perc = extractPart(await load('band-score.musicxml'), 'P4');
  const r = transposePart(perc, { from: I('flute'), to: I('tbn'), octaveShift: 0 });
  const steps = Array.from(r.doc.querySelectorAll('unpitched')).map(u => u.textContent!.replace(/\s/g, ''));
  expect(steps).toEqual(['E4', 'E4', 'E4']);
  expect(clefs(r.doc)).toEqual(['percussion2']); // a percussion clef is never turned into a pitched clef

  // A rest's display position is kept while its clef stays (trombone → euphonium keeps the clefs).
  const tb = transposePart(await load('trombone-tenor.musicxml'), { from: I('tbn'), to: I('euph'), octaveShift: 0 });
  const rest = tb.doc.querySelector('rest')!;
  expect(rest.querySelector('display-step')!.textContent).toBe('D');
  expect(rest.querySelector('display-octave')!.textContent).toBe('4');
  // When the clef changes (trombone → baritone T.C.), the old position would be wrong, so it goes.
  const tc = transposePart(await load('trombone-tenor.musicxml'), { from: I('tbn'), to: I('btc'), octaveShift: 0 });
  expect(tc.doc.querySelector('rest display-step')).toBeNull();
});

test('concert target removes transpose', async () => {
  expect(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('flute'), octaveShift: 0 }).doc.querySelector('transpose')).toBeNull();
});

test('transpose is inserted after the clef when the source had none', async () => {
  const r = transposePart(await load('key-change.musicxml'), fluteToAlto);
  const attrs = r.doc.querySelector('attributes')!;
  expect(Array.from(attrs.children).map(c => c.nodeName)).toEqual(['divisions', 'key', 'time', 'clef', 'transpose']);
  expect(r.doc.querySelectorAll('transpose').length).toBe(1);
});

test('transpose for a target an octave or more off uses octave-change', async () => {
  const r = transposePart(await load('key-change.musicxml'), { from: I('flute'), to: I('tsax'), octaveShift: 0 });
  expect(text(r.doc, 'transpose diatonic')).toBe('-1');
  expect(text(r.doc, 'transpose chromatic')).toBe('-2');
  expect(text(r.doc, 'transpose octave-change')).toBe('-1');
  expect(notesInMeasure(r.doc, '1')[0]).toBe('F5'); // concert E♭4 up a 9th
});

const inline = (attrs: string, body: string) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions>${attrs}<clef><sign>G</sign><line>2</line></clef></attributes>${body}</measure></part>
</score-partwise>`);
const n = (step: string, oct: number, extra = '') => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>4</duration>${extra}</note>`;

test('non-traditional key warns and is left as written', async () => {
  const d = inline('<key><key-step>B</key-step><key-alter>-1</key-alter><key-step>E</key-step><key-alter>-1</key-alter><key-step>F</key-step><key-alter>1</key-alter></key>', n('C', 5));
  const r = transposePart(d, opts);
  expect(r.warnings[0]).toMatch(/Measure 1: unusual key signature/);
  expect(r.warnings).toEqual(['Measure 1: unusual key signature left as written — check this part.']);
  expect(Array.from(r.doc.querySelectorAll('key-step')).map(k => k.textContent)).toEqual(['B', 'E', 'F']);
  expect(notes(r.doc)).toEqual(['G5']); // last valid plan (from fifths 0): up a perfect 5th
});

test('a numbered key applies to its staff only', async () => {
  const d = inline('<staves>2</staves><key number="1"><fifths>0</fifths></key><key number="2"><fifths>4</fifths></key>',
    n('C', 5, '<staff>1</staff>') + '<backup><duration>4</duration></backup>' + n('E', 4, '<staff>2</staff>'));
  const r = transposePart(d, { from: I('flute'), to: I('asax'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([3, -5]);
  expect(notes(r.doc)).toEqual(['A5', 'D♭5']);
  expect(r.respelledKeys).toEqual([{ measure: '1', written: '7 sharps', shown: '5 flats', named: false }]);
});

test('minor mode is named as minor', async () => {
  const d = inline('<key><fifths>4</fifths><mode>minor</mode></key>', n('E', 4));
  const r = transposePart(d, fluteToAlto);
  expect(r.respelledKeys).toEqual([{ measure: '1', written: 'A♯ minor', shown: 'B♭ minor', named: true }]);
});

test('a key without a mode is described by its sharps and flats, not named major', () => {
  const up = transposePart(inline('<key><fifths>5</fifths></key>', n('C', 5)), toClarinet);
  expect(up.respelledKeys).toEqual([{ measure: '1', written: '7 sharps', shown: '5 flats', named: false }]);
  const down = transposePart(inline('<key><fifths>-6</fifths></key>', n('C', 5)), { from: I('cl'), to: I('flute'), octaveShift: 0 });
  expect(down.respelledKeys).toEqual([{ measure: '1', written: '8 flats', shown: '4 sharps', named: false }]);
});

test('part abbreviation and instrument name come from the target', async () => {
  const d = parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Trumpet in B♭</part-name><part-abbreviation>Tpt.</part-abbreviation>
    <part-abbreviation-display><display-text>Tpt.</display-text></part-abbreviation-display>
    <score-instrument id="P1-I1"><instrument-name>Trumpet in B♭</instrument-name></score-instrument></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key></attributes>${n('C', 5)}</measure></part>
</score-partwise>`);
  const r = transposePart(d, opts);
  expect(text(r.doc, 'part-abbreviation')).toBe('E♭ Alto Sax');
  expect(r.doc.querySelector('part-abbreviation-display')).toBeNull();
  expect(text(r.doc, 'score-instrument instrument-name')).toBe('E♭ Alto Sax');
  expect(serialize(r.doc)).not.toContain('Tpt.');
});

test('a quarter-tone note never throws: transposed where possible, with a warning', async () => {
  // B three-quarter-sharp up a perfect 5th is F with alter 2.5, which no accidental can show.
  const d = inline('<key><fifths>0</fifths></key>',
    '<note><pitch><step>B</step><alter>1.5</alter><octave>4</octave></pitch><duration>4</duration></note>' + n('C', 5));
  let r!: ReturnType<typeof transposePart>;
  expect(() => { r = transposePart(d, opts); }).not.toThrow();
  const p = r.doc.querySelector('note > pitch')!;
  expect(p.querySelector('step')!.textContent).toBe('G'); // F𝄪 + quarter tone = G quarter-sharp
  expect(p.querySelector('alter')!.textContent).toBe('0.5');
  expect(p.querySelector('octave')!.textContent).toBe('5');
  expect(notes(r.doc)[1]).toBe('G5');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone note rewritten — check this part.']);
});

test('a quarter-tone note that cannot be spelled at all is left as written, and says so', async () => {
  const d = inline('<key><fifths>0</fifths></key>', '<note><pitch><step>B</step><alter>1e400</alter><octave>4</octave></pitch><duration>4</duration></note>');
  let r!: ReturnType<typeof transposePart>;
  expect(() => { r = transposePart(d, opts); }).not.toThrow();
  expect(r.doc.querySelector('note > pitch > step')!.textContent).toBe('B');
  expect(r.doc.querySelector('note > pitch > alter')!.textContent).toBe('1e400');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone note left as written — check this part.']);
});

test('a quarter-tone chord symbol is rewritten with its own warning', async () => {
  const d = inline('<key><fifths>0</fifths></key>',
    '<harmony><root><root-step>B</root-step><root-alter>1.5</root-alter></root><kind>major</kind></harmony>' + n('C', 5));
  const r = transposePart(d, opts);
  expect(text(r.doc, 'root-step')).toBe('G');
  expect(text(r.doc, 'root-alter')).toBe('0.5');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone chord symbol rewritten — check this part.']);
});

test('a quarter-tone note that letter arithmetic can spell just moves', async () => {
  const d = inline('<key><fifths>0</fifths></key>', '<note><pitch><step>C</step><alter>0.5</alter><octave>5</octave></pitch><duration>4</duration></note>');
  const r = transposePart(d, opts);
  const p = r.doc.querySelector('note > pitch')!;
  expect(p.querySelector('step')!.textContent).toBe('G');
  expect(p.querySelector('alter')!.textContent).toBe('0.5');
});

test('chord notes and grace notes are transposed', async () => {
  const d = inline('<key><fifths>0</fifths></key>',
    n('D', 5, '').replace('<pitch>', '<grace/><pitch>').replace('<duration>4</duration>', '') + n('C', 5) + n('E', 5).replace('<note>', '<note><chord/>'));
  expect(notes(transposePart(d, opts).doc)).toEqual(['A5', 'G5', 'B5']);
});

test('stems keep the source directions (OSMD automatic stems are worse on high notes)', () => {
  const d = inline('<key><fifths>0</fifths></key>', n('C', 5, '<stem>down</stem>') + n('E', 4, '<stem>up</stem>'));
  const r = transposePart(d, opts);
  expect(Array.from(r.doc.querySelectorAll('stem')).map(s => s.textContent)).toEqual(['down', 'up']);
  expect(notes(r.doc)).toEqual(['G5', 'B4']);
});

/** A part with no <key> at all (some exports leave it out for C major). */
const noKey = (attrs: string | null) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1"><measure number="1">${attrs === null ? '' : `<attributes>${attrs}</attributes>`}${n('C', 5)}</measure><measure number="2">${n('D', 5)}</measure></part>
</score-partwise>`);

test('a part with no key signature gets one, in schema order', () => {
  const r = transposePart(noKey('<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>'), fluteToAlto);
  expect(keys(r.doc)).toEqual([3]); // concert C major → A major for alto sax
  const attrs = r.doc.querySelector('attributes')!;
  expect(Array.from(attrs.children).map(c => c.nodeName)).toEqual(['divisions', 'key', 'time', 'clef', 'transpose']);
  expect(notes(r.doc)).toEqual(['A5', 'B5']);
});

test('a part with no attributes at all gets a key in a new <attributes>', () => {
  const r = transposePart(noKey(null), { from: I('flute'), to: I('cl'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([2]); // D major for B♭ clarinet
  const m1 = r.doc.querySelector('measure')!;
  expect(m1.firstElementChild!.nodeName).toBe('attributes');
  expect(Array.from(m1.firstElementChild!.children).map(c => c.nodeName)).toEqual(['key', 'transpose']);
});

test('an ornament accidental is left as written, with a warning', () => {
  const trill = '<notations><ornaments><trill-mark/><accidental-mark>sharp</accidental-mark></ornaments></notations>';
  const d = parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Trumpet</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key></attributes>${n('C', 5)}</measure>
  <measure number="2">${n('C', 5, trill)}</measure></part></score-partwise>`);
  const r = transposePart(d, opts);
  expect(r.warnings).toEqual(['Measure 2: ornament accidental left as written — check it.']);
  expect(text(r.doc, 'accidental-mark')).toBe('sharp');
});

/** A concert-pitch part: each measure is [fifths-or-null, mode, [step, alter, octave][]]; notes are whole-ish quarters. */
const keyedPart = (ms: [number | null, string, [string, number, number][]][]) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${ms.map(([f, mode, ns], i) => `<measure number="${i + 1}"><attributes>${i === 0 ? '<divisions>1</divisions>' : ''}${f === null ? '' : `<key><fifths>${f}</fifths><mode>${mode}</mode></key>`}${i === 0 ? '<clef><sign>G</sign><line>2</line></clef>' : ''}</attributes>
    ${ns.map(([s, a, o]) => `<note><pitch><step>${s}</step>${a ? `<alter>${a}</alter>` : ''}<octave>${o}</octave></pitch><duration>1</duration></note>`).join('')}</measure>`).join('')}</part>
</score-partwise>`);
const toClarinet: TransposeOptions = { from: I('concert'), to: I('cl'), octaveShift: 0 };
const alters = (d: Document) => Array.from(d.querySelectorAll('pitch > alter')).map(a => Number(a.textContent));
const sounding = (d: Document) => Array.from(d.querySelectorAll('note > pitch')).map(p => {
  const t = (tag: string) => p.querySelector(tag)?.textContent ?? '0';
  return 12 * (Number(t('octave')) + 1) + [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.indexOf(t('step'))] + Number(t('alter'));
});

test('6 sharps with double sharps becomes 6 flats when that needs fewer double accidentals', () => {
  const src = keyedPart([[4, 'minor', [['C', 1, 4], ['B', 1, 4], ['F', 2, 4], ['E', 0, 4]]]]);
  const r = transposePart(src, toClarinet);
  expect(keys(r.doc)).toEqual([-6]); // E♭ minor, not D♯ minor
  expect(alters(r.doc).every(a => Math.abs(a) < 2)).toBe(true);
  expect(sounding(r.doc)).toEqual(sounding(src).map(m => m + 2));
  expect(r.respelledKeys).toEqual([{ measure: '1', written: 'D♯ minor', shown: 'E♭ minor', named: true }]);
});

test('6 sharps with no double accidentals either way stays as it is', () => {
  const r = transposePart(keyedPart([[4, 'major', [['C', 1, 4], ['E', 0, 4], ['G', 1, 4]]]]), toClarinet);
  expect(keys(r.doc)).toEqual([6]);
  expect(r.respelledKeys).toEqual([]);
});

test('only the key region that lands on 6 sharps is switched', () => {
  const r = transposePart(keyedPart([
    [0, 'major', [['C', 0, 4], ['D', 0, 4]]],
    [4, 'minor', [['B', 1, 4], ['F', 2, 4]]],
  ]), toClarinet);
  expect(keys(r.doc)).toEqual([2, -6]);
  expect(r.respelledKeys.map(k => k.measure)).toEqual(['2']);
});

test('numbered keys landing on 6 sharps together choose one spelling for every staff', () => {
  // Concert 4 sharps → clarinet 6 sharps on both staves; only staff 1 has notes that need double sharps.
  const src = inline('<staves>2</staves><key number="1"><fifths>4</fifths></key><key number="2"><fifths>4</fifths></key>',
    n('B', 4, '<staff>1</staff>').replace('<step>B</step>', '<step>B</step><alter>1</alter>')
      + n('F', 4, '<staff>1</staff>').replace('<step>F</step>', '<step>F</step><alter>2</alter>')
      + '<backup><duration>8</duration></backup>' + n('E', 3, '<staff>2</staff>') + n('B', 2, '<staff>2</staff>'));
  const r = transposePart(src, toClarinet);
  expect(keys(r.doc)).toEqual([-6, -6]);
  expect(sounding(r.doc)).toEqual(sounding(src).map(m => m + 2));
  expect(r.respelledKeys).toEqual([{ measure: '1', written: '6 sharps', shown: '6 flats', named: false }]);
});

test('a concert-pitch target keeps the composer\'s 6-sharp or 6-flat key', () => {
  const src = keyedPart([[-6, 'major', [['B', -2, 4], ['E', -2, 4]]]]);
  const r = transposePart(src, { from: I('concert'), to: I('concert'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([-6]);
  expect(r.respelledKeys).toEqual([]);
  expect(sounding(r.doc)).toEqual(sounding(src));
});
