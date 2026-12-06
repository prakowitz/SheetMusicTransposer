import fs from 'node:fs';
import { loadMusicXml } from '../../src/musicxml/load';
import { getInstrument } from '../../src/music/instruments';
import { pitchName } from '../../src/music/pitch';

export const load = async (f: string): Promise<Document> => {
  const b = fs.readFileSync(new URL('../fixtures/' + f, import.meta.url));
  return loadMusicXml(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

export const I = getInstrument;

const STEPS = 'CDEFGAB';
const SYM: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };

const child = (el: Element, tag: string): Element | undefined => Array.from(el.children).find(c => c.nodeName === tag);
const childText = (el: Element, tag: string): string => (child(el, tag)?.textContent ?? '').trim();

const pitchOf = (p: Element): string =>
  pitchName({ step: STEPS.indexOf(childText(p, 'step')), alter: Number(childText(p, 'alter') || 0), octave: Number(childText(p, 'octave')) });

/** pitchName of every pitched note, in document order. */
export const notes = (doc: Document | Element): string[] =>
  Array.from(doc.querySelectorAll('note > pitch')).map(pitchOf);

/** Every <fifths> value, in document order. */
export const keys = (doc: Document): number[] =>
  Array.from(doc.querySelectorAll('key > fifths')).map(f => Number(f.textContent));

/** Trimmed text of the first element matching selector, or null. */
export const text = (doc: Document, selector: string): string | null => {
  const el = doc.querySelector(selector);
  return el ? (el.textContent ?? '').trim() : null;
};

/** Each <clef> as sign + line, e.g. 'G2', 'F4', 'C4'. */
export const clefs = (doc: Document): string[] =>
  Array.from(doc.querySelectorAll('clef')).map(c => childText(c, 'sign') + childText(c, 'line'));

/** Each chord symbol's root as a pitch-class name, e.g. 'C', 'B♭'. */
export const harmonyRoots = (doc: Document): string[] =>
  Array.from(doc.querySelectorAll('harmony > root')).map(r => childText(r, 'root-step') + (SYM[Number(childText(r, 'root-alter') || 0)] ?? '?'));

/** pitchName of every pitched note in the measure with that number. */
export const notesInMeasure = (doc: Document, n: string): string[] => {
  const m = Array.from(doc.querySelectorAll('measure')).find(x => x.getAttribute('number') === n);
  return m ? notes(m) : [];
};
