import { test, expect } from 'vitest';
import fs from 'node:fs';
import { loadMusicXml } from '../../src/musicxml/load';
import { listParts, extractPart, staffCount, keepStaff } from '../../src/musicxml/parts';

const load = async (f: string) => {
  const b = fs.readFileSync(new URL('../fixtures/' + f, import.meta.url));
  return loadMusicXml(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

test('lists parts with detection', async () => {
  const p = listParts(await load('band-score.musicxml'));
  expect(p.map(x => x.detected?.id ?? null)).toEqual(['flute', 'cl', 'asax', null]);
  expect(p[1].transpose).toBeNull();
  expect(p[2].transpose).toEqual({ steps: -5, semis: -9 });
  expect(p[3].pitched).toBe(false);
  expect(p[0].pitched).toBe(true);
});
test('trumpet part', async () => {
  const [p] = listParts(await load('trumpet-ode.musicxml'));
  expect(p).toMatchObject({ id: 'P1', name: 'Trumpet in B♭', transpose: { steps: -1, semis: -2 } });
  expect(p.detected?.id).toBe('tpt');
});
test('extractPart keeps one part', async () => {
  const d = extractPart(await load('band-score.musicxml'), 'P3');
  expect(d.documentElement.nodeName).toBe('score-partwise');
  expect(d.querySelectorAll('part').length).toBe(1);
  expect(d.querySelector('part')!.getAttribute('id')).toBe('P3');
  expect(d.querySelectorAll('score-part').length).toBe(1);
  expect(d.querySelector('movement-title, work-title')).not.toBeNull();
  expect(d.querySelector('identification')).not.toBeNull();
  expect(d.querySelector('defaults')).not.toBeNull();
});
test('extractPart unknown id throws', async () => {
  const doc = await load('band-score.musicxml');
  expect(() => extractPart(doc, 'nope')).toThrow();
});
test('a name that disagrees with the transposition is flagged', async () => {
  const doc = await load('trumpet-ode.musicxml');
  doc.querySelector('part-name')!.textContent = 'Alto Saxophone';
  const [p] = listParts(doc);
  expect(p.detected?.id).toBe('cl'); // the file's B♭ transposition wins
  expect(p.mismatch).toBe(true);
  const [ok] = listParts(await load('trumpet-ode.musicxml'));
  expect(ok.mismatch).toBe(false);
});

import { scoreTitle } from '../../src/musicxml/parts';
const score = (head: string) => new DOMParser().parseFromString(`<score-partwise version="4.0">${head}<part-list/></score-partwise>`, 'application/xml');
test('scoreTitle: work title, then movement title, then the title credit, then the first credit words', () => {
  expect(scoreTitle(score('<work><work-title> Ode </work-title></work><movement-title>Mvt</movement-title>'))).toBe('Ode');
  expect(scoreTitle(score('<movement-title>Mvt</movement-title>'))).toBe('Mvt');
  expect(scoreTitle(score('<credit page="1"><credit-type>composer</credit-type><credit-words>L. van Beethoven</credit-words></credit>'
    + '<credit page="1"><credit-type>title</credit-type><credit-words>Ode to Joy</credit-words></credit>'))).toBe('Ode to Joy');
  expect(scoreTitle(score('<credit page="1"><credit-words>March of the Toys</credit-words></credit><credit page="1"><credit-words>Victor Herbert</credit-words></credit>'))).toBe('March of the Toys');
  expect(scoreTitle(score('<credit page="1"><credit-type>composer</credit-type><credit-words>Anon.</credit-words></credit>'))).toBe('');
  expect(scoreTitle(score(''))).toBe('');
});

test('scoreTitle joins a title credit that is split into several pieces', () => {
  expect(scoreTitle(score('<credit page="1"><credit-type>title</credit-type><credit-words>Sonate No. 14, </credit-words><credit-words>Moonlight</credit-words></credit>'))).toBe('Sonate No. 14, Moonlight');
  expect(scoreTitle(score('<credit page="1"><credit-words>Two </credit-words><credit-words> parts</credit-words></credit>'))).toBe('Two parts');
  expect(scoreTitle(score('<work><work-title>Ode</work-title></work><credit><credit-words>A</credit-words><credit-words>B</credit-words></credit>'))).toBe('Ode');
});

const kid = (e: Element, tag: string) => Array.from(e.children).find(c => c.nodeName === tag);
const num = (e: Element, tag: string) => Number(kid(e, tag)?.textContent ?? 0);

const voiceOf = (n: Element) => kid(n, 'voice')?.textContent?.trim() || '1';

/** Each voice's home staff: the staff holding most of its notes in the part (a tie goes to the lower staff). */
function homes(doc: Document): Map<string, number> {
  const count = new Map<string, number[]>();
  for (const n of Array.from(doc.querySelectorAll('note'))) {
    const c = count.get(voiceOf(n)) ?? [];
    const st = num(n, 'staff') || 1;
    c[st] = (c[st] ?? 0) + 1;
    count.set(voiceOf(n), c);
  }
  return new Map(Array.from(count, ([v, c]) => {
    let best = 0;
    c.forEach((k, i) => { if (k > (c[best] ?? 0)) best = i; });
    return [v, best];
  }));
}

/**
 * Per measure: each pitched note as "pitch@onset", the measure's length (time cursor at the end),
 * each voice's total time, and whether every voice's beams and tuplets open and close in the measure.
 * With `staff`, only voices whose home is that staff count (chord members follow their head).
 */
function timeline(doc: Document, staff?: number) {
  const home = homes(doc);
  return Array.from(doc.querySelectorAll('measure')).map(m => {
    let t = 0, last = 0, maxT = 0, kept = true, balanced = true;
    const out: string[] = [];
    const voices: Record<string, number> = {};
    const open: Record<string, number> = {};
    const step = (key: string, d: number) => { open[key] = (open[key] ?? 0) + d; if (open[key] < 0) balanced = false; };
    for (const c of Array.from(m.children)) {
      if (c.nodeName === 'backup') t -= num(c, 'duration');
      else if (c.nodeName === 'forward') t += num(c, 'duration');
      else if (c.nodeName === 'note') {
        const chord = !!kid(c, 'chord'), grace = !!kid(c, 'grace');
        const at = chord ? last : t;
        if (!chord) { last = t; kept = staff === undefined || home.get(voiceOf(c)) === staff; }
        const p = kid(c, 'pitch');
        const v = voiceOf(c);
        if (kept) {
          if (p) out.push(`${kid(p, 'step')!.textContent}${kid(p, 'octave')!.textContent}@${at}`);
          if (!chord && !grace) voices[v] = (voices[v] ?? 0) + num(c, 'duration');
          for (const b of Array.from(c.querySelectorAll(':scope > beam'))) {
            const k = `${v} beam ${b.getAttribute('number') ?? '1'}`, s = b.textContent!.trim();
            if (s === 'begin') step(k, 1);
            else if (s === 'end') step(k, -1);
          }
          for (const tu of Array.from(c.querySelectorAll('notations > tuplet'))) step(`${v} tuplet`, tu.getAttribute('type') === 'start' ? 1 : -1);
        }
        if (!chord && !grace) t += num(c, 'duration');
      }
      maxT = Math.max(maxT, t);
    }
    if (Object.values(open).some(n => n !== 0)) balanced = false;
    return { notes: out, end: t, maxT, voices, balanced };
  });
}

test('staffCount reads <staves>, defaulting to 1', async () => {
  expect(staffCount(await load('piano-two-staves.musicxml'))).toBe(2);
  expect(staffCount(await load('trumpet-ode.musicxml'))).toBe(1);
});

for (const staff of [1, 2]) {
  test(`keepStaff(${staff}) keeps one staff with the same timing`, async () => {
    const src = await load('piano-two-staves.musicxml');
    const before = new XMLSerializer().serializeToString(src);
    const out = keepStaff(src, staff);
    expect(new XMLSerializer().serializeToString(src)).toBe(before); // source untouched
    expect(out).not.toBe(src);
    expect(staffCount(out)).toBe(1);
    expect(out.querySelector('staves')).toBeNull();
    expect(out.querySelector('part-symbol')).toBeNull();
    expect(out.querySelector('note > staff, direction > staff, forward > staff')).toBeNull();
    const clefs = Array.from(out.querySelectorAll('clef'));
    expect(clefs).toHaveLength(1);
    expect(clefs[0].hasAttribute('number')).toBe(false);
    expect(clefs[0].querySelector('sign')!.textContent).toBe(staff === 1 ? 'G' : 'F');
    expect(out.querySelectorAll('key')).toHaveLength(1);
    expect(out.querySelectorAll('staff-details')).toHaveLength(1);
    expect(out.querySelector('attributes [number], print [number]')).toBeNull();
    const a = timeline(src, staff), b = timeline(out);
    expect(b.map(x => x.notes)).toEqual(a.map(x => x.notes));
    expect(b.map(x => x.voices)).toEqual(a.map(x => x.voices));
    expect(b.every(x => x.balanced)).toBe(true);
    const full = timeline(src);
    expect(b.map(x => x.end)).toEqual(full.map(x => x.end));
    expect(b.map(x => x.maxT)).toEqual(full.map(x => x.maxT));
    const dirs = Array.from(out.querySelectorAll('direction')).map(d => d.textContent!.trim());
    expect(dirs.some(d => d.includes('Moderato'))).toBe(true); // tempo on staff 1: kept for every staff
    expect(out.querySelectorAll('direction metronome')).toHaveLength(1);
    expect(dirs.some(d => d.includes('legato'))).toBe(staff === 2);
    expect(out.querySelectorAll('direction dynamics').length).toBe(1); // the lower staff has none of its own
    expect(out.querySelector('pedal')).toBeNull();
  });
}

test('a voice stays together on its home staff, even where it crosses to the other staff', async () => {
  const src = await load('piano-two-staves.musicxml');
  const upper = keepStaff(src, 1), lower = keepStaff(src, 2);
  expect(timeline(upper)[1].notes).toContain('E4@1'); // voice 1 dips onto the lower staff
  expect(timeline(lower)[1].notes).not.toContain('E4@1');
  // Measure 5: a triplet arpeggio in voice 1 with its middle note on the lower staff.
  const m5 = (d: Document) => d.querySelectorAll('measure')[4];
  expect(timeline(upper)[4].notes).toEqual(['G4@0', 'C4@1', 'E4@2', 'D5@3']);
  expect(timeline(upper)[4].balanced).toBe(true);
  expect(m5(upper).querySelectorAll('beam')).toHaveLength(3);
  expect(m5(upper).querySelectorAll('tuplet')).toHaveLength(2);
  expect(m5(upper).querySelectorAll('slur')).toHaveLength(2);
  expect(m5(upper).querySelectorAll('note > staff')).toHaveLength(0);
  expect(timeline(lower)[4].notes).toEqual(['C3@0']);
  expect(m5(lower).querySelectorAll('beam, tuplet, slur')).toHaveLength(0);
  expect(lower.querySelectorAll('tie')).toHaveLength(2);
});

test('keepStaff on a 1-staff part returns an equal copy', async () => {
  const src = await load('trumpet-ode.musicxml');
  const out = keepStaff(src, 1);
  expect(out).not.toBe(src);
  expect(new XMLSerializer().serializeToString(out)).toBe(new XMLSerializer().serializeToString(src));
});

import { transposePart } from '../../src/musicxml/transpose';
import { getInstrument } from '../../src/music/instruments';

test('a cross-staff measure stays balanced through keepStaff and transposePart', async () => {
  const src = await load('piano-two-staves.musicxml');
  for (const staff of [1, 2]) {
    const out = transposePart(keepStaff(src, staff),
      { from: getInstrument('concert'), to: getInstrument(staff === 1 ? 'cl' : 'tbn'), octaveShift: 0 }).doc;
    expect(timeline(out).every(x => x.balanced)).toBe(true);
    expect(timeline(out).map(x => x.voices)).toEqual(timeline(src, staff).map(x => x.voices));
  }
});

/** A 2-staff piano part (divisions 1, 4/4) with the given measures' contents. */
const piano = (...measures: string[]) => new DOMParser().parseFromString(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${measures.map((body, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions><staves>2</staves></attributes>' : ''}${body}</measure>`).join('')}</part></score-partwise>`, 'application/xml');
const note = (pitch: string, voice: number, staff: number, extra = '', dur = 4) =>
  `<note><pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch><duration>${dur}</duration><voice>${voice}</voice><type>whole</type><staff>${staff}</staff>${extra}</note>`;

test('a tie or slur whose other end was removed is dropped', () => {
  const src = piano(
    note('C5', 1, 1, '<notations><slur type="start" number="1"/></notations>') + '<backup><duration>4</duration></backup>'
      + note('E3', 5, 2, '<tie type="start"/><notations><tied type="start"/></notations>'),
    note('E3', 1, 2, '<tie type="stop"/><notations><tied type="stop"/></notations>') + '<backup><duration>4</duration></backup>'
      + note('G2', 5, 2, '<notations><slur type="stop" number="1"/></notations>'),
  );
  for (const staff of [1, 2]) {
    const out = keepStaff(src, staff);
    expect(out.querySelectorAll('note')).toHaveLength(2);
    expect(out.querySelectorAll('slur, tie, tied, notations')).toHaveLength(0);
  }
});

const dir = (staff: number, types: string, attrs = '', sound = '') =>
  `<direction${attrs}>${types.split('|').map(t => `<direction-type>${t}</direction-type>`).join('')}<staff>${staff}</staff>${sound}</direction>`;
const both = note('C5', 1, 1) + '<backup><duration>4</duration></backup>' + note('C3', 5, 2);
const kept = (d: Document) => Array.from(d.querySelectorAll('direction')).map(x => x.querySelector('direction-type > *')!.nodeName
  + (x.querySelector('words')?.textContent ?? ''));

test('tempo, rehearsal marks, segno, coda and tempo words from the other staff are kept', () => {
  const src = piano(dir(1, '<words>Adagio</words>', ' placement="below"', '<sound tempo="44"/>')
    + dir(1, '<metronome><beat-unit>quarter</beat-unit><per-minute>44</per-minute></metronome>')
    + dir(1, '<rehearsal>A</rehearsal>') + dir(1, '<segno/>') + dir(1, '<coda/>')
    + dir(1, '<words>Allegro</words>', ' placement="above"')
    + dir(1, '<words>sempre pp</words>', ' placement="below"') + both);
  const out = keepStaff(src, 2);
  expect(kept(out)).toEqual(['wordsAdagio', 'metronome', 'rehearsal', 'segno', 'coda', 'wordsAllegro']);
  expect(out.querySelector('direction > staff')).toBeNull();
});

test('dynamics and hairpins from the other staff fill in only where the kept staff has none', () => {
  const src = piano(
    dir(1, '<dynamics><p/></dynamics>') + dir(2, '<dynamics><f/></dynamics>') + dir(1, '<wedge type="crescendo"/>')
      + note('C5', 1, 1, '', 2) + dir(1, '<dynamics><mf/></dynamics>') + dir(1, '<wedge type="stop"/>') + note('D5', 1, 1, '', 2)
      + '<backup><duration>4</duration></backup>' + note('C3', 5, 2, '', 2) + dir(2, '<wedge type="diminuendo"/>') + note('D3', 5, 2, '', 2),
    note('C5', 1, 1, '', 2) + dir(1, '<dynamics><pp/></dynamics>') + note('D5', 1, 1, '', 2)
      + '<backup><duration>4</duration></backup>' + dir(2, '<wedge type="stop"/>') + note('C3', 5, 2),
  );
  // Lower staff: staff 1's p and crescendo at 0 meet its own f, and its mf at 2 meets the lower diminuendo:
  // all dropped (with the crescendo's stop). Staff 1's pp in measure 2 fills in.
  expect(kept(keepStaff(src, 2))).toEqual(['dynamics', 'wedge', 'dynamics', 'wedge']);
  expect(Array.from(keepStaff(src, 2).querySelectorAll('dynamics > *')).map(d => d.nodeName)).toEqual(['f', 'pp']);
  // Upper staff: the lower diminuendo at 2 meets staff 1's own mf, so it goes, and its stop with it.
  expect(Array.from(keepStaff(src, 1).querySelectorAll('dynamics > *')).map(d => d.nodeName)).toEqual(['p', 'mf', 'pp']);
  expect(Array.from(keepStaff(src, 1).querySelectorAll('wedge')).map(w => w.getAttribute('type'))).toEqual(['crescendo', 'stop']);
});

test('pedal marks are dropped from every staff, octave lines from the other staff', () => {
  const src = piano(dir(1, '<pedal type="start"/>') + dir(2, '<pedal type="start"/>|<words>Ped. sempre</words>', ' placement="above"')
    + dir(1, '<octave-shift type="down" size="8"/>') + dir(2, '<octave-shift type="up" size="8"/>') + both);
  expect(kept(keepStaff(src, 1))).toEqual(['wordsPed. sempre', 'octave-shift']);
  expect(keepStaff(src, 1).querySelector('octave-shift')!.getAttribute('type')).toBe('down');
  expect(kept(keepStaff(src, 2))).toEqual(['wordsPed. sempre', 'octave-shift']);
  expect(keepStaff(src, 2).querySelector('octave-shift')!.getAttribute('type')).toBe('up');
  expect(keepStaff(src, 2).querySelector('pedal')).toBeNull();
});
