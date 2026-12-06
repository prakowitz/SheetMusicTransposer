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
