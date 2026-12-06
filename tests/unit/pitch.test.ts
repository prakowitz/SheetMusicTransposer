import { describe, expect, test } from 'vitest';
import {
  midi, transposePitch, spellMidi, keyAlter, intervalFifths, describeInterval,
  pitchName, parsePitch, addIntervals, subtractIntervals, addInterval,
} from '../../src/music/pitch';

const P = (s: string) => parsePitch(s)!;
const iv = (steps: number, semis: number) => ({ steps, semis });
test('midi', () => { expect(midi(P('C4'))).toBe(60); expect(midi(P('Bb3'))).toBe(58); expect(midi(P('B#3'))).toBe(60); });
test('up a perfect 5th', () => expect(pitchName(transposePitch(P('E4'), iv(4, 7), 1))).toBe('B4'));
test('down a major 6th keeps letters', () => expect(pitchName(transposePitch(P('C5'), iv(-5, -9), -3))).toBe('E♭4'));
test('double sharp is kept', () => expect(pitchName(transposePitch(P('E#4'), iv(4, 7), 6))).toBe('B♯4'));
test('triple sharp falls back to spelling', () => expect(pitchName(transposePitch(P('F##4'), iv(1, 3), 7))).toBe('A♯4'));
test('spellMidi uses key', () => { expect(pitchName(spellMidi(61, -4))).toBe('D♭4'); expect(pitchName(spellMidi(61, 2))).toBe('C♯4'); expect(pitchName(spellMidi(66, -1))).toBe('G♭4'); });
test('keyAlter', () => { expect(keyAlter(3, 1)).toBe(1); expect(keyAlter(6, -1)).toBe(-1); expect(keyAlter(0, 1)).toBe(0); });
test('intervalFifths', () => { expect(intervalFifths(iv(4, 7))).toBe(1); expect(intervalFifths(iv(1, 2))).toBe(2); expect(intervalFifths(iv(7, 12))).toBe(0); });
test('describeInterval', () => {
  expect(describeInterval(iv(4, 7))).toEqual({ text: 'a perfect 5th', direction: 'up' });
  expect(describeInterval(iv(-8, -14))).toEqual({ text: 'an octave and a major 2nd', direction: 'down' });
  expect(describeInterval(iv(14, 24))).toEqual({ text: '2 octaves', direction: 'up' });
  expect(describeInterval(iv(0, 0))).toEqual({ text: 'the same pitch', direction: 'none' });
  expect(describeInterval(iv(6, 9)).text).toBe('a diminished 7th');
});
test('parsePitch rejects junk', () => { expect(parsePitch('H4')).toBeNull(); expect(parsePitch('C#')).toEqual({ step: 0, alter: 1, octave: 4 }); });
test('parsePitch accepts variants', () => {
  expect(P('C##5')).toEqual({ step: 0, alter: 2, octave: 5 });
  expect(P('Ebb4')).toEqual({ step: 2, alter: -2, octave: 4 });
  expect(P('B♭4')).toEqual({ step: 6, alter: -1, octave: 4 });
});
test('pitchName double accidentals', () => { expect(pitchName({ step: 0, alter: 2, octave: 4 })).toBe('C𝄪4'); expect(pitchName({ step: 6, alter: -2, octave: 3 })).toBe('B𝄫3'); });
test('interval arithmetic', () => {
  expect(addIntervals(iv(4, 7), iv(1, 2))).toEqual(iv(5, 9));
  expect(subtractIntervals(iv(5, 9), iv(1, 2))).toEqual(iv(4, 7));
  expect(addInterval(P('E4'), iv(4, 7))).toEqual({ step: 6, alter: 0, octave: 4 });
});
