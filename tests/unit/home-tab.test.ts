import { test, expect, vi, beforeEach } from 'vitest';
import { load, I } from './helpers';

vi.mock('../../src/render/osmd', () => ({ renderScore: vi.fn(async () => {}), clearScore: vi.fn() }));
const range = vi.hoisted(() => ({ fail: '' as '' | 'check' | 'octave' }));
vi.mock('../../src/musicxml/range', async (orig) => {
  const real = await orig<typeof import('../../src/musicxml/range')>();
  return {
    ...real,
    outOfRange: (...a: Parameters<typeof real.outOfRange>) => {
      if (range.fail === 'check') throw new Error('boom');
      return real.outOfRange(...a);
    },
    bestOctaveShift: (...a: Parameters<typeof real.bestOctaveShift>) => {
      if (range.fail === 'octave') throw new Error('boom');
      return real.bestOctaveShift(...a);
    },
  };
});
const { TargetTab } = await import('../../src/pages/home-tab');

const REWRITE_FAIL = "We couldn't rewrite this part. The file may use something we don't support yet.";
beforeEach(() => { range.fail = ''; });

test('a working part has output and no alert', async () => {
  const t = new TargetTab(I('asax'));
  t.setSource({ part: await load('trumpet-ode.musicxml'), from: I('tpt') });
  expect(t.output).toContain('<score-partwise');
  expect(t.panel.querySelector('[role=alert]')).toBeNull();
});

test('a failing range check shows the failure alert and offers no part', async () => {
  range.fail = 'check';
  const t = new TargetTab(I('asax'));
  expect(() => t.setSource({ part: null as unknown as Document, from: I('tpt') })).not.toThrow();
  t.setSource({ part: await load('trumpet-ode.musicxml'), from: I('tpt') });
  expect(t.panel.querySelector('[role=alert]')?.textContent).toBe(REWRITE_FAIL);
  expect(t.output).toBeNull();
  expect(t.panel.querySelector('.ok')).toBeNull();
});

test('a failing best-octave guess falls back to the usual octave', async () => {
  range.fail = 'octave';
  const t = new TargetTab(I('asax'));
  expect(() => t.setSource({ part: null as unknown as Document, from: I('tpt') })).not.toThrow();
  t.setSource({ part: await load('trumpet-ode.musicxml'), from: I('tpt') });
  expect(t.octave).toBe(0);
  expect(t.output).toContain('<score-partwise');
});

const staffSelect = (t: InstanceType<typeof TargetTab>) =>
  Array.from(t.panel.querySelectorAll('select')).find(s => s.id.endsWith('-staff')) as HTMLSelectElement | undefined;
const labels = (s: HTMLSelectElement) => Array.from(s.options).map(o => o.textContent);

test('a two-staff part offers a Staff choice, upper staff first for a flute', async () => {
  const t = new TargetTab(I('flute'));
  t.setSource({ part: await load('piano-two-staves.musicxml'), from: I('concert') });
  const sel = staffSelect(t)!;
  expect(t.panel.querySelector(`label[for="${sel.id}"]`)?.textContent).toBe('Staff');
  expect(labels(sel)).toEqual(['Upper staff (right hand)', 'Lower staff (left hand)', 'Both staves']);
  expect(sel.value).toBe('1');
  expect(t.output).not.toContain('<staves>');
  // The Staff select comes before Octave.
  const row = t.panel.querySelector('.row')!;
  expect(row.querySelector('select')).toBe(sel);
});

test('changing the staff redoes the output and the best octave', async () => {
  const t = new TargetTab(I('flute'));
  t.setSource({ part: await load('piano-two-staves.musicxml'), from: I('concert') });
  const upper = t.output;
  const upperOct = t.octave;
  const sel = staffSelect(t)!;
  sel.value = '2';
  sel.dispatchEvent(new Event('change'));
  expect(t.output).not.toBe(upper);
  expect(t.output).not.toContain('<staves>');
  expect(t.octave).not.toBe(upperOct); // bass notes need a different octave than the treble ones
  const octSel = Array.from(t.panel.querySelectorAll('select')).find(s => s.id.endsWith('-oct')) as HTMLSelectElement;
  expect(octSel.value).toBe(String(t.octave));
  expect(Array.from(octSel.options).filter(o => o.textContent!.includes('(best fit)'))).toHaveLength(1);
  sel.value = 'all';
  sel.dispatchEvent(new Event('change'));
  expect(t.output).toContain('<staves>2</staves>');
});

test('concert pitch and marimba default to all staves; 3 staves are named by number', async () => {
  const part = await load('piano-two-staves.musicxml');
  for (const id of ['concert', 'marimba']) {
    const t = new TargetTab(I(id));
    t.setSource({ part, from: I('concert') });
    expect(staffSelect(t)!.value).toBe('all');
    expect(t.output).toContain('<staves>2</staves>');
  }
  const three = part.cloneNode(true) as Document;
  three.querySelector('staves')!.textContent = '3';
  const t = new TargetTab(I('flute'));
  t.setSource({ part: three, from: I('concert') });
  expect(labels(staffSelect(t)!)).toEqual(['Staff 1', 'Staff 2', 'Staff 3', 'All staves']);
});

test('a one-staff part shows no Staff choice', async () => {
  const t = new TargetTab(I('asax'));
  t.setSource({ part: await load('trumpet-ode.musicxml'), from: I('tpt') });
  expect(staffSelect(t)).toBeUndefined();
  expect(t.panel.textContent).not.toContain('Staff');
});

const concertPart = (key: string, notesXml: string) => new DOMParser().parseFromString(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions>${key}<clef><sign>G</sign><line>2</line></clef></attributes>${notesXml}</measure></part>
</score-partwise>`, 'application/xml');
const quarter = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><type>quarter</type></note>`;

test('the key-respelling notice names the key only when the file gives its mode', async () => {
  const t = new TargetTab(I('cl'));
  t.setSource({ part: concertPart('<key><fifths>5</fifths></key>', quarter('B', 4)), from: I('concert') });
  expect(t.panel.textContent).toContain('Measure 1: written with 5 flats instead of 7 sharps, which sounds the same and is easier to read.');
  t.setSource({ part: concertPart('<key><fifths>5</fifths><mode>major</mode></key>', quarter('B', 4)), from: I('concert') });
  expect(t.panel.textContent).toContain('Measure 1: written in D♭ major instead of C♯ major, which sounds the same and is easier to read.');
});

test('the far-outside hint suggests another staff only when a Staff choice is shown', async () => {
  const high = Array.from({ length: 8 }, () => quarter('C', 7)).join('');
  const one = new TargetTab(I('tuba'));
  one.setSource({ part: concertPart('<key><fifths>0</fifths></key>', high), from: I('concert') });
  expect(one.panel.textContent).toContain('Try another octave, or choose a different instrument.');
  const two = new TargetTab(I('tuba'));
  const piano = concertPart('<key><fifths>0</fifths></key><staves>2</staves>', high.replaceAll('</type>', '</type><staff>1</staff>'));
  two.setSource({ part: piano, from: I('concert') });
  expect(two.panel.textContent).toContain('Try another octave or staff, or choose a different instrument.');
});
