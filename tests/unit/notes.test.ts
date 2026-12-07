import { expect, test } from 'vitest';
import { parseNotes, asciiName, transposeNotes, bestShiftForMidi, inRange, soundsText } from '../../src/music/notes';
import { getInstrument as I } from '../../src/music/instruments';
import { pitchName } from '../../src/music/pitch';
import { partInterval } from '../../src/music/instruments';

test('parseNotes carries the octave forward and reports bad tokens', () => {
  const r = parseNotes('D4 Eb F# c5, Bb | zz H2');
  expect(r.notes.map(pitchName)).toEqual(['D4', 'E♭4', 'F♯4', 'C5', 'B♭5']);
  expect(r.bad).toEqual(['zz', 'H2']);
});
test('parseNotes of empty text', () => expect(parseNotes('   ')).toEqual({ notes: [], bad: [] }));
test('asciiName round-trips through parseNotes', () => {
  const r = parseNotes('Bb3 C##4 Dbb5 E4 F#-1');
  expect(r.notes.map(asciiName).join(' ')).toBe('Bb3 C##4 Dbb5 E4 F#-1');
});
test('trumpet Ode to Joy to alto sax: up a 5th, C major to G major', () => {
  const r = transposeNotes(parseNotes('E4 E4 F4 G4').notes, partInterval(I('tpt'), I('asax'), 0), 0);
  expect(r.fifths).toBe(1);
  expect(r.notes.map(pitchName)).toEqual(['B4', 'B4', 'C5', 'D5']);
});
test('respelled key moves the notes with it', () => {
  // concert E major to alto: C♯ major respelled as D♭ major
  const r = transposeNotes(parseNotes('E4 G#4').notes, partInterval(I('concert'), I('asax'), 0), 4);
  expect(r.fifths).toBe(-5);
  expect(r.respelled).toBe(true);
  expect(r.notes.map(pitchName)).toEqual(['D♭5', 'F5']);
});
test('bestShiftForMidi picks the octave that fits most notes', () => {
  // Concert Bb3..F4 for tuba: down an octave fits better
  expect(bestShiftForMidi([58, 60, 62, 65], I('concert'), I('tuba'))).toBe(-1);
  expect(bestShiftForMidi([62, 64, 65], I('tpt'), I('asax'))).toBe(0);
  expect(bestShiftForMidi([], I('tpt'), I('tuba'))).toBe(0);
  expect(bestShiftForMidi([60], I('tpt'), I('concert'))).toBe(0);
});
test('inRange', () => {
  expect(inRange({ step: 0, alter: 0, octave: 4 }, I('flute'))).toBe(true);
  expect(inRange({ step: 0, alter: 0, octave: 3 }, I('flute'))).toBe(false);
  expect(inRange({ step: 0, alter: 0, octave: 0 }, I('concert'))).toBe(true);
});
test('soundsText', () => {
  expect(soundsText(I('flute'))).toBe('as written');
  expect(soundsText(I('tpt'))).toBe('a major 2nd lower');
  expect(soundsText(I('picc'))).toBe('an octave higher');
});

// M-8: a staff row on the reference page reads like one measure.
import { rowAccidentals } from '../../src/music/notes';
test('rowAccidentals: a later F after F♯ on the same row shows a natural', () => {
  const ns = parseNotes('F#4 G4 F4').notes;
  expect(rowAccidentals(ns, 0)).toEqual([1, null, 0]);
});
test('rowAccidentals: key signature notes show nothing; notes off the key always show theirs', () => {
  expect(rowAccidentals(parseNotes('Bb4 C5 Bb4').notes, -2)).toEqual([null, null, null]);
  expect(rowAccidentals(parseNotes('C#5 D5 C#5 C5').notes, 0)).toEqual([1, null, 1, 0]);
  expect(rowAccidentals(parseNotes('B4 Bb4').notes, -1)).toEqual([0, -1]); // B natural in F major, then back to B♭
  expect(rowAccidentals(parseNotes('F#4 F5').notes, 0)).toEqual([1, 0]); // same letter, other octave: a courtesy natural
  expect(rowAccidentals(parseNotes('F4 G4 F4').notes, 0)).toEqual([null, null, null]);
});
