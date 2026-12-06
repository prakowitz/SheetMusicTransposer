# Band Transposer Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free static website where band directors and students upload a MusicXML part or score, rewrite it for one or more band instruments, and print it or download it. It also has a quick-reference converter and a help page.

**Architecture:**
- **Music engine:** a pure TypeScript engine (`src/music/`) does all pitch and key math.
- **MusicXML layer:** `src/musicxml/` applies the engine to MusicXML documents (DOM `Document`s) and never touches the screen.
- **Pages:** three static pages (`index.html`, `reference.html`, `help.html`) wire the engine to the screen. OpenSheetMusicDisplay draws the music and is loaded only once a file has been chosen.
- **No server.** Files never leave the browser.

**Tech Stack:** TypeScript 5, Vite 6 (multi-page build), Vitest with jsdom (unit tests), @playwright/test (browser tests), opensheetmusicdisplay, jszip, vexflow 4.2.3 (quick reference staff), @fontsource/instrument-sans, @fontsource/instrument-serif.

**Spec:** `docs/superpowers/specs/2026-12-06-band-transposer-design.md`

## Global Constraints

- Static site only, with no backend. After load, the site makes no network requests to any origin but its own: no CDN, no Google Fonts, no analytics.
- Free and with no account or sign-in. Local storage holds settings only (last targets, octave, paper size). There are no cookies.
- Browsers: current Chrome (including ChromeOS), Safari (including iPadOS), Edge and Firefox. It must stay usable on a low-end Chromebook.
- Dependencies: MIT, BSD or Apache licences only.
- Never present wrong notes as right. Anything not handled is reported to the user in plain text and never silently dropped.
- Respell keys of more than 6 sharps or flats to the enharmonic key, and tell the user.
- Ranges are approximate and labelled "about".
- Copy is plain language for students. "Concert pitch", "key signature" and "octave" are fine; theory jargon is not.
- Keyboard-usable, readable at 200% zoom, and colour is never the only warning signal.
- Build output uses relative paths (Vite `base: './'`), so any static host works.

## Review Focus

1. **Divisi and chords on one staff** (for example Trumpet 1 and 2 sharing a staff). Every chord note is transposed. Accidentals are shared across voices on the same staff within a measure, so two notes on the same letter with different alters each show the right sign. Test: Task 5.
2. **A part with no `<transpose>` element but a name like "Trumpet in B♭"** (common in Finale exports). Detection falls back to the name. Test: Task 2.
3. **A key change mid-piece into a key that needs respelling** (for example a concert-E section going to alto sax). Only that section respells, its notes are respelled to match, and the notice names the measure. Test: Task 4.
4. **A tie across a barline into an altered note.** No accidental is repeated on the tied-to note, and the next untied note in that measure still gets its accidental. Test: Task 5.
5. **Someone uploads a `.mscz`, `.musx`, `.sib`, PDF, photo, or a broken file.** They get a specific message telling them how to export MusicXML, or pointing to the "Have a PDF?" walkthrough. They never see a blank page or a stack trace. Test: Task 3 (loader) and Task 8 (message on screen).

---

## File Structure

```
band-transposer/
  index.html                 home: transpose a file
  reference.html             quick reference (ported prototype) + printable key chart
  help.html                  export how-tos, "Have a PDF?", concert pitch, privacy
  prototype/index.html       the current prototype, moved here unchanged (reference only, not built)
  src/
    music/pitch.ts           Pitch and Interval types, letter and semitone arithmetic, spelling, naming
    music/keys.ts            key names, per-key transposition plan with enharmonic respell
    music/instruments.ts     instrument table, part-to-part interval, detection
    musicxml/load.ts         File → Document (.musicxml/.xml/.mxl), LoadError kinds
    musicxml/parts.ts        list parts, extract one part as its own document
    musicxml/transpose.ts    transposePart: pitches, keys, harmony, transpose element, clef, name
    musicxml/accidentals.ts  recompute displayed accidentals per measure per staff
    musicxml/range.ts        written pitches, out-of-range list, best octave shift
    musicxml/save.ts         serialize, file names, zip, download
    render/osmd.ts           lazy OpenSheetMusicDisplay rendering (screen and print)
    pages/home.ts            home page controller
    pages/print.ts           print one or all parts
    pages/reference.ts       quick reference controller (prototype logic on shared modules)
    pages/keychart.ts        12 concert keys × instruments table
    styles/site.css          shared look (from the prototype) + print stylesheet
  tests/
    unit/*.test.ts           Vitest
    e2e/*.spec.ts            Playwright
    fixtures/*.musicxml      hand-authored, written in the style of MuseScore 4 and Finale exports
    fixtures/real/           real exports supplied by the owner later; e2e runs every file here
  .github/workflows/deploy.yml  build + publish to GitHub Pages (runs only when the owner enables Pages)
```

---

### Task 1: Project setup and pitch engine

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `src/music/pitch.ts`
- Move: `index.html` → `prototype/index.html`
- Test: `tests/unit/pitch.test.ts`

**Interfaces:**
- Produces, in `src/music/pitch.ts`:
  - `interface Pitch { step: number; alter: number; octave: number }`: step 0–6 = C–B, alter −2..2, octave as in scientific pitch (C4 = middle C).
  - `interface Interval { steps: number; semis: number }`: diatonic steps and semitones.
  - `midi(p: Pitch): number`: C4 = 60.
  - `addInterval(p: Pitch, iv: Interval): Pitch`: letter arithmetic. The result's alter may fall outside ±2.
  - `spellMidi(m: number, keyFifths: number): Pitch`: prefers the key's own spelling, then flats if `keyFifths < 0`, otherwise sharps.
  - `transposePitch(p: Pitch, iv: Interval, keyFifths: number): Pitch`: `addInterval`, falling back to `spellMidi` when |alter| > 2.
  - `keyAlter(step: number, fifths: number): number`: the alter the key signature gives that letter.
  - `intervalFifths(iv: Interval): number`: `7*semis - 12*steps`.
  - `addIntervals(a: Interval, b: Interval): Interval`, `subtractIntervals(a: Interval, b: Interval): Interval`.
  - `describeInterval(iv: Interval): { text: string; direction: 'up' | 'down' | 'none' }`: for example "a perfect 5th", "an octave and a major 2nd", "2 octaves".
  - `pitchName(p: Pitch): string`: "B♭4", using ♭ ♯ 𝄫 𝄪.
  - `parsePitch(s: string): Pitch | null`: accepts `Bb4`, `F#3`, `C##5`, `Ebb4`, `B♭4`. With the octave omitted, octave = 4.

- [ ] **Step 1: Set up the project.** Run `npm init -y`, install the dev dependencies (`typescript vite vitest jsdom @playwright/test`) and the dependencies (`opensheetmusicdisplay jszip vexflow@4.2.3 @fontsource/instrument-sans @fontsource/instrument-serif`). Add these scripts: `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`), `e2e` (`playwright test --trace off`).
  - In `vite.config.ts`, set `base: './'` and `build.rollupOptions.input` to the three html files.
  - In `vitest.config.ts`, set `environment: 'jsdom'` and include `tests/unit`.
  - `git mv index.html prototype/index.html`, then create placeholder `index.html`, `reference.html` and `help.html`, each containing just a `<h1>`.

- [ ] **Step 2: Write the failing tests** in `tests/unit/pitch.test.ts`:

```ts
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
```

- [ ] **Step 3: Run** `npx vitest run tests/unit/pitch.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement `src/music/pitch.ts`.** The prototype's `midi`, `move`, `spell`, `keyAcc` and `ival` functions are the reference. Generalise them to these names and types.
- [ ] **Step 5: Run** `npx vitest run tests/unit/pitch.test.ts`. Expected: PASS. Also run `npm run build`. Expected: build succeeds.
- [ ] **Step 6: Commit** with the message `feat: project setup and pitch engine`.

---

### Task 2: Keys and instruments

**Files:**
- Create: `src/music/keys.ts`, `src/music/instruments.ts`
- Test: `tests/unit/keys.test.ts`, `tests/unit/instruments.test.ts`

**Interfaces:**
- Consumes: Task 1 `Interval`, `intervalFifths`, `addIntervals`, `subtractIntervals`.
- Produces, in `keys.ts`:
  - `planForKey(iv: Interval, fifths: number): { interval: Interval; fifths: number; respelled: boolean }`. Here `fifths` is the original key. While the result is above +6, subtract 12 and add 1 to `interval.steps`. While it is below −6, add 12 and subtract 1. `respelled` is true if either loop ran.
  - `keyName(fifths: number, mode?: 'major' | 'minor'): string`, for example "B♭ major" or "G minor".
- Produces, in `instruments.ts`:
  - `interface Instrument { id: string; name: string; clef: 'treble' | 'bass'; transpose: Interval; range: { low: number; high: number } | null; match: RegExp[] }`. `transpose` is written → sounding. `range` is in written MIDI.
  - `INSTRUMENTS: Instrument[]`, and `getInstrument(id: string): Instrument` (throws on an unknown id).
  - `partInterval(from: Instrument, to: Instrument, octaveShift: number): Interval`, which is `from.transpose − to.transpose + octaveShift × {7, 12}`.
  - `detectInstrument(name: string, transpose: Interval | null): Instrument | null`. It tries name patterns first, most specific first (bass clarinet before clarinet, baritone sax before baritone). It then falls back to the first instrument whose `transpose` equals the given one. It returns null if neither matches.

**Instrument table.** Copy the 21 prototype rows (ids, names, clefs, intervals and ranges) from `prototype/index.html`, then add these:

| id | name | clef | steps | semis | low | high |
|---|---|---|---|---|---|---|
| acl | E♭ Alto Clarinet | treble | -5 | -9 | 52 | 84 |
| cacl | E♭ Contra-alto Clarinet | treble | -12 | -21 | 52 | 79 |
| cbcl | B♭ Contrabass Clarinet | treble | -15 | -26 | 52 | 79 |
| cornet | B♭ Cornet | treble | -1 | -2 | 54 | 82 |
| flug | B♭ Flugelhorn | treble | -1 | -2 | 54 | 79 |
| mello | F Mellophone | treble | -4 | -7 | 54 | 81 |
| ebhn | E♭ Horn | treble | -5 | -9 | 54 | 81 |
| timp | Timpani | bass | 0 | 0 | 40 | 57 |
| marimba | Marimba | treble | 0 | 0 | 48 | 96 |

Rename the prototype's `tpt` to "B♭ Trumpet", since cornet now has its own row.

- [ ] **Step 1: Write the failing tests.**

```ts
// keys.test.ts
test('concert E to alto sax respells C# major to Db major', () => {
  expect(planForKey({ steps: 5, semis: 9 }, 4)).toEqual({ interval: { steps: 6, semis: 9 }, fifths: -5, respelled: true });
});
test('trumpet C major to alto G major, no respell', () =>
  expect(planForKey({ steps: 4, semis: 7 }, 0)).toEqual({ interval: { steps: 4, semis: 7 }, fifths: 1, respelled: false }));
test('6 flats stays', () => expect(planForKey({ steps: 0, semis: 0 }, -6).fifths).toBe(-6));
test('keyName', () => { expect(keyName(-2)).toBe('B♭ major'); expect(keyName(-2, 'minor')).toBe('G minor'); expect(keyName(6)).toBe('F♯ major'); });
// instruments.test.ts
test('trumpet to alto is up a perfect 5th', () => expect(partInterval(getInstrument('tpt'), getInstrument('asax'), 0)).toEqual({ steps: 4, semis: 7 }));
test('octave shift', () => expect(partInterval(getInstrument('tpt'), getInstrument('tuba'), -1)).toEqual({ steps: -8, semis: -14 }));
test('detect by name', () => {
  expect(detectInstrument('Trumpet in B♭ 1', null)?.id).toBe('tpt');
  expect(detectInstrument('Bass Clarinet', null)?.id).toBe('bcl');
  expect(detectInstrument('Bari Sax', null)?.id).toBe('bsax');
  expect(detectInstrument('Horn in F', null)?.id).toBe('hn');
  expect(detectInstrument('Alto Saxophone', null)?.id).toBe('asax');
});
test('detect by transpose when name is unknown', () => expect(detectInstrument('Part 3', { steps: -5, semis: -9 })?.id).toBe('asax'));
test('unknown', () => expect(detectInstrument('Part 3', null)).toBeNull());
test('every instrument has a unique id and sane range', () => {
  expect(new Set(INSTRUMENTS.map(i => i.id)).size).toBe(INSTRUMENTS.length);
  for (const i of INSTRUMENTS) if (i.range) expect(i.range.low).toBeLessThan(i.range.high);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/keys.test.ts tests/unit/instruments.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `keys.ts` and `instruments.ts`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: key planning and instrument table`.

---

### Task 3: Load MusicXML and list parts

**Files:**
- Create: `src/musicxml/load.ts`, `src/musicxml/parts.ts`, `tests/fixtures/trumpet-ode.musicxml` (one part named "Trumpet in B♭", title "Ode to Joy", with `<transpose>` −1/−2, 8 measures, C major, starting E4 E4 F4 G4), `tests/fixtures/band-score.musicxml` (four parts: Flute, Clarinet in B♭ with no `<transpose>`, Alto Saxophone, Percussion as unpitched), `tests/fixtures/sample.mxl` (the trumpet file zipped with `META-INF/container.xml`)
- Test: `tests/unit/load.test.ts`, `tests/unit/parts.test.ts`

**Interfaces:**
- Consumes: Task 2 `detectInstrument`, Task 1 `Interval`.
- Produces, in `load.ts`:
  - `class LoadError extends Error { kind: 'native-format' | 'pdf-or-image' | 'timewise' | 'not-musicxml' | 'too-large' }`
  - `loadMusicXml(name: string, data: ArrayBuffer): Promise<Document>`
  - It checks the file extension first:
    - `.mscz .mscx .musx .mus .sib .dorico .ptb` → `native-format`
    - `.pdf .png .jpg .jpeg .heic .webp` → `pdf-or-image`
  - For `.mxl`, or any file starting with the zip header `PK`, it unzips with JSZip and reads the rootfile named in `META-INF/container.xml`.
  - Larger than 20 MB → `too-large`.
  - Root `score-timewise` → `timewise`.
  - A parse error, or a root other than `score-partwise` → `not-musicxml`.
- Produces, in `parts.ts`:
  - `interface PartInfo { id: string; name: string; transpose: Interval | null; pitched: boolean; detected: Instrument | null }`
  - `listParts(doc: Document): PartInfo[]`. `name` comes from `part-name`, or `part-abbreviation` if that is empty. `transpose` comes from the part's first `<transpose>`, with `octave-change` folded in as ±7/±12. `pitched` is false when the part has no `<pitch>` notes.
  - `extractPart(doc: Document, partId: string): Document`. This is a new `score-partwise` document keeping `work`, `movement-title`, `identification` and `defaults`, with only that part in `part-list` and in the body.

- [ ] **Step 1: Write the fixtures**, then write the failing tests:

```ts
// load.test.ts — fixtures read with fs.readFileSync → ArrayBuffer
test('loads .musicxml', async () => expect((await loadMusicXml('a.musicxml', buf('trumpet-ode.musicxml'))).documentElement.nodeName).toBe('score-partwise'));
test('loads .mxl', async () => expect((await loadMusicXml('a.mxl', buf('sample.mxl'))).querySelectorAll('note').length).toBeGreaterThan(0));
test.each([['song.mscz', 'native-format'], ['song.musx', 'native-format'], ['part.pdf', 'pdf-or-image'], ['part.jpg', 'pdf-or-image']])('%s → %s', async (n, kind) =>
  await expect(loadMusicXml(n, new ArrayBuffer(8))).rejects.toMatchObject({ kind }));
test('garbage xml', async () => await expect(loadMusicXml('x.xml', enc('<html><body>hi'))).rejects.toMatchObject({ kind: 'not-musicxml' }));
test('timewise', async () => await expect(loadMusicXml('x.xml', enc('<score-timewise/>'))).rejects.toMatchObject({ kind: 'timewise' }));
// parts.test.ts
test('lists parts with detection', async () => {
  const p = listParts(await load('band-score.musicxml'));
  expect(p.map(x => x.detected?.id ?? null)).toEqual(['flute', 'cl', 'asax', null]);
  expect(p[1].transpose).toBeNull();
  expect(p[3].pitched).toBe(false);
});
test('extractPart keeps one part', async () => {
  const d = extractPart(await load('band-score.musicxml'), 'P3');
  expect(d.querySelectorAll('part').length).toBe(1);
  expect(d.querySelectorAll('score-part').length).toBe(1);
  expect(d.querySelector('movement-title, work-title')).not.toBeNull();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/load.test.ts tests/unit/parts.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `load.ts` and `parts.ts`. Use the `DOMParser` in jsdom and the browser. Detect a parse failure with `parsererror`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: load MusicXML and list parts`.

---

### Task 4: Transpose a part

**Files:**
- Create: `src/musicxml/transpose.ts`, `tests/fixtures/key-change.musicxml` (concert-pitch flute part: measures 1–4 in E♭ major with `fifths -3`, measures 5–8 in E major with `fifths 4`, chord symbols in measure 1, a G♯4 in measure 6), `tests/fixtures/trombone-tenor.musicxml` (bass clef with a tenor-clef change in measure 3)
- Test: `tests/unit/transpose.test.ts`

**Interfaces:**
- Consumes:
  - Task 1: `transposePitch`, `Pitch`
  - Task 2: `planForKey`, `partInterval`, `keyName`, `Instrument`
  - Task 3: `extractPart`
  - Task 5: `respellAccidentals`. Call it last. Until Task 5 lands, import a stub that does nothing.
- Produces:
  - `interface TransposeOptions { from: Instrument; to: Instrument; octaveShift: number }`
  - `interface TransposeResult { doc: Document; respelledKeys: { measure: string; written: string; shown: string }[]; warnings: string[] }`
  - `transposePart(part: Document, o: TransposeOptions): TransposeResult`. It never mutates `part` (it clones it first).

**Behaviour** (one walk through measures in order):

- **The current plan.** It is `planForKey(partInterval(...), currentFifths)` and is recomputed at every `<key>`. Before any key, fifths = 0.
  - A key with `number="n"` applies to that staff only.
  - A key without `<fifths>` (non-traditional, using `<key-step>`) is left untouched. It adds the warning `Measure {n}: unusual key signature left as written — check this part.`, and notes keep the last valid plan.
- **Notes.** For every `<pitch>`, apply `transposePitch` with the plan's interval and new fifths, and write back `step`, `alter` (removing it when 0) and `octave`. `<unpitched>` and `<rest>` are left untouched.
- **Chord symbols.** For `<harmony>`, move `root-step`/`root-alter` and `bass-step`/`bass-alter` the same way, using octave 4 as a placeholder.
- **Transposition marking.** Every `<transpose>` is replaced with the target's values: `diatonic` = `to.transpose.steps mod 7` (signed toward zero), `chromatic` = semis remainder, and `octave-change` when the target is an octave or more off. A concert-pitch target has no `<transpose>`. If the source had none, insert one in the first `<attributes>` after `<clef>`.
- **Clefs.** When `from.clef !== to.clef`, every `<clef>` becomes the target's clef (treble = G/2, bass = F/4) and any `clef-octave-change` is removed. When the clefs match, they are left alone.
- **Part name.** It becomes `"{to.name} (from {original part name})"`.
- **Respelled keys.** Each respelled key adds `{ measure, written, shown }`, for example `{ measure: '5', written: 'C♯ major', shown: 'D♭ major' }`.

- [ ] **Step 1: Write the failing tests.** Helper: `notes(doc)` returns `pitchName` for each pitched note in order. `keys(doc)` returns each `<fifths>` value.

```ts
test('trumpet → alto sax: notes up a 5th, key C → G, transpose element updated', async () => {
  const r = transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: 0 });
  expect(notes(r.doc).slice(0, 4)).toEqual(['B4', 'B4', 'C5', 'D5']);
  expect(keys(r.doc)).toEqual([1]);
  expect(text(r.doc, 'transpose diatonic')).toBe('-5'); expect(text(r.doc, 'transpose chromatic')).toBe('-9');
  expect(text(r.doc, 'part-name')).toBe('E♭ Alto Sax (from Trumpet in B♭)');
});
test('input is not mutated', async () => { const d = await load('trumpet-ode.musicxml'); const before = serialize(d); transposePart(d, opts); expect(serialize(d)).toBe(before); });
test('mid-piece key change respells only that section', async () => {
  const r = transposePart(await load('key-change.musicxml'), { from: I('flute'), to: I('asax'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([0, -5]);                       // C major, then D♭ major (not C♯)
  expect(r.respelledKeys).toEqual([{ measure: '5', written: 'C♯ major', shown: 'D♭ major' }]);
  expect(notesInMeasure(r.doc, '6')).toContain('F5');          // G♯4 concert → E♯5, respelled F5 in D♭ major
});
test('chord symbols move', async () => expect(harmonyRoots(transposePart(await load('key-change.musicxml'), fluteToAlto).doc)[0]).toBe('C'));  // concert E♭ → C
test('clef replaced when families differ, kept when same', async () => {
  const tp = await load('trombone-tenor.musicxml');
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('btc'), octaveShift: 0 }).doc)).toEqual(['G2', 'G2']);
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('euph'), octaveShift: 0 }).doc)).toEqual(['F4', 'C4']);
});
test('octave shift', async () => expect(notes(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: -1 }).doc)[0]).toBe('B3'));
test('unpitched and rests untouched', async () => { /* band-score P4 → any target: unpitched display-step/display-octave unchanged */ });
test('concert target removes transpose', async () => expect(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('flute'), octaveShift: 0 }).doc.querySelector('transpose')).toBeNull());
test('non-traditional key warns', async () => { /* inline doc with <key><key-step>…</key-step> → warnings[0] matches /Measure 1: unusual key signature/ */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/transpose.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `transposePart` as described above. Read all child elements by tag name, never by position.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: transpose MusicXML parts`.

---

### Task 5: Recompute accidentals

**Files:**
- Create: `src/musicxml/accidentals.ts`, `tests/fixtures/accidentals.musicxml` (trumpet part: a chord C♯5+C5 on one staff in two voices, a tie from F♯4 across a barline, a cautionary natural with `cautionary="yes"`, an E♯4 that becomes B♯4 for alto)
- Modify: `src/musicxml/transpose.ts` (replace the stub import)
- Test: `tests/unit/accidentals.test.ts`

**Interfaces:**
- Consumes: Task 1 `keyAlter`.
- Produces: `respellAccidentals(part: Document): void`, which mutates in place.

**Algorithm** (the signature and tests don't settle this, so it is spelled out):

```
for each measure, for each staff (note/staff, default 1):
  state = Map<"step+octave", alter>
  fifths = the key in force for that staff at that point (keys may change inside the measure)
  for each pitched note in document order (chord notes, grace notes and all voices included):
    expected = state.get(stepOctave) ?? keyAlter(step, fifths)
    tiedIn = note has <tie type="stop">, and it is the first note at that stepOctave in this measure
    if tiedIn: remove <accidental>; state.set(stepOctave, alter); continue
    if alter !== expected: set <accidental> to sharp | flat | natural | double-sharp | flat-flat; state.set(stepOctave, alter)
    else if the original <accidental> had cautionary="yes" or parentheses="yes": keep it, with the value for alter
    else: remove <accidental>
```

Insert `<accidental>` in schema order: after `type`/`dot`, and before the first of `time-modification, stem, notehead, notehead-text, staff, beam, notations, lyric, play, listen`.

- [ ] **Step 1: Write the failing tests.**

```ts
const alto = (d: Document) => transposePart(d, { from: I('tpt'), to: I('asax'), octaveShift: 0 }).doc;
test('chord notes on one staff share state', async () => expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '1')).toEqual(['sharp', 'natural']));  // G♯5 then G5 in G major
test('tie across barline: no repeat, next untied note still marked', async () => expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '3')).toEqual([null, 'sharp']));
test('cautionary kept with new value', async () => expect(cautionaryInMeasure(alto(await load('accidentals.musicxml')), '4')).toEqual(['natural']));
test('E♯4 becomes B♯4 with a sharp', async () => expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '5')).toContain('sharp'));  // E♯4 → B♯4 in G major
test('key signature notes get no accidental', async () => expect(accidentalsInMeasure(alto(await load('trumpet-ode.musicxml')), '1').every(a => a === null)).toBe(true));
test('accidental element placed before stem', async () => { /* each <accidental>'s following siblings never include type/dot */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/accidentals.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `respellAccidentals` and wire it into `transposePart`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all unit tests PASS.
- [ ] **Step 5: Commit** with the message `feat: recompute accidentals after transposing`.

---

### Task 6: Range check, saving and the all-pairs check

**Files:**
- Create: `src/musicxml/range.ts`, `src/musicxml/save.ts`
- Test: `tests/unit/range.test.ts`, `tests/unit/save.test.ts`, `tests/unit/allpairs.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces, in `range.ts`:
  - `writtenNotes(part: Document): { measure: string; midi: number; name: string }[]`
  - `outOfRange(part: Document, inst: Instrument): { measure: string; name: string; high: boolean }[]`, which is empty when `inst.range` is null.
  - `bestOctaveShift(source: Document, from: Instrument, to: Instrument): number`. It tries the candidates `[0, -1, 1, -2, 2]` in that order and keeps the first with the most notes in range. It computes from MIDI only, without transposing the document.
  - `summarizeRange(list: { measure: string; name: string; high: boolean }[], inst: Instrument): string`, for example "4 notes are above the usual alto sax range (about), in measures 12 and 31."
- Produces, in `save.ts`:
  - `serialize(doc: Document): string`. Prepends `<?xml version="1.0" encoding="UTF-8"?>` and the MusicXML 4.0 partwise DOCTYPE when missing.
  - `partFileName(title: string, inst: Instrument): string`, for example `"Ode to Joy - E-flat Alto Sax.musicxml"`. Spell ♭/♯ as `-flat`/`-sharp`, and strip `/\:*?"<>|`.
  - `zipParts(files: { name: string; xml: string }[]): Promise<Blob>`
  - `downloadBlob(blob: Blob, name: string): void`, using an object URL and a temporary `<a download>`.

- [ ] **Step 1: Write the failing tests.**

```ts
test('trumpet ode fits alto', async () => expect(outOfRange(alto(await load('trumpet-ode.musicxml')), I('asax'))).toEqual([]));
test('trumpet ode for tuba needs octaves down', async () => expect(bestOctaveShift(await load('trumpet-ode.musicxml'), I('tpt'), I('tuba'))).toBeLessThan(0));
test('summary names measures', () => expect(summarizeRange([{ measure: '12', name: 'G6', high: true }, { measure: '31', name: 'A6', high: true }], I('asax'))).toBe('2 notes are above the usual E♭ Alto Sax range (about), in measures 12 and 31.'));
test('file name', () => expect(partFileName('Ode to Joy', I('asax'))).toBe('Ode to Joy - E-flat Alto Sax.musicxml'));
test('serialize round-trips', async () => { const d = await load('trumpet-ode.musicxml'); expect(new DOMParser().parseFromString(serialize(d), 'application/xml').querySelectorAll('note').length).toBe(d.querySelectorAll('note').length); });
test('zip holds every part', async () => { const z = await JSZip.loadAsync(await zipParts([{ name: 'a.musicxml', xml: '<a/>' }, { name: 'b.musicxml', xml: '<b/>' }])); expect(Object.keys(z.files).sort()).toEqual(['a.musicxml', 'b.musicxml']); });
// allpairs.test.ts — the spec's "every pair in all 15 keys" check
test.each(INSTRUMENTS.flatMap(a => INSTRUMENTS.map(b => [a.id, b.id])))('%s → %s keeps concert pitch in all keys', (a, b) => {
  for (let k = -7; k <= 7; k++) {
    const doc = chromaticScalePart(k, I(a));     // test helper: one octave chromatic, spelled in key k
    const out = transposePart(doc, { from: I(a), to: I(b), octaveShift: 0 }).doc;
    const src = writtenNotes(doc).map(n => n.midi + I(a).transpose.semis);
    const dst = writtenNotes(out).map(n => n.midi + I(b).transpose.semis);
    expect(dst).toEqual(src);
    expect(Math.abs(Number(out.querySelector('fifths')!.textContent))).toBeLessThanOrEqual(6);
  }
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/range.test.ts tests/unit/save.test.ts tests/unit/allpairs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `range.ts` and `save.ts`. Put `chromaticScalePart` in `tests/unit/helpers.ts`, alongside the shared helpers: `load`, `I` (getInstrument), `notes`, `keys`, `text`, `clefs`, `harmonyRoots`, `notesInMeasure`, `accidentalsInMeasure`, `cautionaryInMeasure` and `alto`. Task 4 and Task 5 tests import them from there too; create the file in Task 4.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Commit** with the message `feat: range check, save, zip, all-pairs check`.

---

### Task 7: Site shell, look and rendering

**Files:**
- Create: `src/styles/site.css`, `src/render/osmd.ts`
- Modify: `index.html`, `reference.html`, `help.html` (shared header and nav)
- Test: `tests/e2e/shell.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Produces:
  - `renderScore(el: HTMLElement, xml: string, o?: { page?: 'Letter_P' | 'A4_P' | 'Endless' }): Promise<void>`. It loads OSMD with `await import('opensheetmusicdisplay')`, using `{ autoResize: true, backend: 'svg', drawTitle: true, drawPartNames: true, pageFormat: o?.page ?? 'Endless' }`.
  - CSS classes for later tasks: `.band`, `.sheet`, `.warn`, `.ok`, `.tabs`, `.tab[aria-selected]`, `.btn`, `.btn.pri`, `.print-only`, `.screen-only`.

**Look:** carry the prototype's red header, white "music paper" sheet, Instrument Serif headings and Instrument Sans text, self-hosted through `@fontsource`. Light and dark both follow `prefers-color-scheme`. The nav is three links: Transpose a file, Quick reference, Help. The current page carries `aria-current="page"`.

**Playwright config:** `testDir: tests/e2e`, `webServer: { command: 'npm run build && npx vite preview --port 4173', port: 4173 }`, `use.launchOptions.executablePath: process.env.CHROMIUM_PATH` (set this to `/opt/pw-browsers/chromium` in the cloud environment), and projects for chromium plus a 390×844 phone viewport.

- [ ] **Step 1: Write the failing e2e test:**

```ts
test('every page loads with nav and no outside requests', async ({ page }) => {
  const outside: string[] = []; page.on('request', r => { if (!r.url().startsWith('http://localhost:4173')) outside.push(r.url()); });
  for (const p of ['/', '/reference.html', '/help.html']) {
    await page.goto(p);
    await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(outside).toEqual([]);
});
```

- [ ] **Step 2: Run** `npm run e2e -- tests/e2e/shell.spec.ts`. Expected: FAIL (no nav).
- [ ] **Step 3: Implement** the shared header, nav, `site.css` and `renderScore`.
- [ ] **Step 4: Run the same command.** Expected: PASS on both projects.
- [ ] **Step 5: Commit** with the message `feat: site shell, styles, OSMD renderer`.

---

### Task 8: Home page: upload, parts, several targets, preview

**Files:**
- Create: `src/pages/home.ts`, `tests/e2e/home.spec.ts`
- Modify: `index.html`

**Interfaces:**
- Consumes:
  - Task 3: `loadMusicXml`, `LoadError`, `listParts`, `extractPart`
  - Task 4: `transposePart`
  - Task 6: `outOfRange`, `bestOctaveShift`, `summarizeRange`
  - Task 7: `renderScore`
  - Task 2: `INSTRUMENTS`
- Produces: `window.__bt` in non-production builds only, for e2e inspection. It is not relied on by other tasks.

**Behaviour:**
- **Drop zone and file input.** They accept `.musicxml,.xml,.mxl,.pdf,.png,.jpg,.jpeg`.
- **Part select.** Lists pitched parts only. Unpitched parts are listed as disabled, with the note "(percussion, nothing to transpose)".
- **"Written for" select.** Preselects `detected`. If detection is null, it shows "We couldn't tell; please pick" and preselects nothing; transposing waits until a choice is made.
- **"Rewrite for".** A checkbox list of `INSTRUMENTS` grouped by family (woodwinds, brass, percussion, other), plus "Concert pitch".
  - Each ticked instrument adds a tab.
  - When a tab is added, its octave is set by `bestOctaveShift`.
- **Each tab** shows:
  - an octave control (−2..+2)
  - a range summary in `.warn`, or "All notes fit the usual … range (about)." in `.ok`
  - a respelled-key notice for each `respelledKeys` entry: "Measure 5: written in D♭ major instead of C♯ major, which sounds the same and is easier to read."
  - every warning
  - the preview through `renderScore`
- **LoadError messages** (exact copy):
  - `native-format`: "This looks like a {app} file. Export it as MusicXML first (see Help → Exporting MusicXML), then upload that." `{app}` comes from the extension: mscz/mscx → MuseScore, musx/mus → Finale, sib → Sibelius, dorico → Dorico.
  - `pdf-or-image`: "Reading PDFs and photos is coming soon. For now, you can convert it to MusicXML for free; see Help → Have a PDF?"
  - `timewise`: "This MusicXML file uses an unusual layout (timewise). Re-export it from your notation app as standard MusicXML."
  - `not-musicxml`: "This file isn't MusicXML, or it's damaged. Try exporting it again."
  - `too-large`: "This file is over 20 MB. Try exporting just the part you need."
- **Remembered settings.** Ticked targets are remembered in local storage under `bt:targets`.

- [ ] **Step 1: Write the failing e2e tests:**

```ts
test('upload trumpet part, make alto and horn parts', async ({ page }) => {
  await page.goto('/'); await page.setInputFiles('input[type=file]', 'tests/fixtures/trumpet-ode.musicxml');
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
  await page.getByLabel('E♭ Alto Sax').check(); await page.getByLabel('F Horn').check();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('.sheet svg').first()).toBeVisible();
  await expect(page.getByText('All notes fit the usual E♭ Alto Sax range (about).')).toBeVisible();
});
test('score: pick a part, percussion disabled, unknown instrument asks', async ({ page }) => { /* band-score: P4 option disabled; P2 "Clarinet" detected as cl */ });
test.each([['song.mscz', 'MuseScore file'], ['part.pdf', 'coming soon']])('%s shows help', async ({ page }, name, text) => {
  await page.goto('/'); await page.setInputFiles('input[type=file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toContainText(text);
});
test('respelled key notice', async ({ page }) => { /* key-change fixture, flute → alto: text "Measure 5: written in D♭ major instead of C♯ major" visible */ });
test('every file in fixtures/real renders without error', async ({ page }) => { /* loop dir; skip if empty; collect pageerror; expect none */ });
```

- [ ] **Step 2: Run** `npm run e2e -- tests/e2e/home.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `home.ts` and the `index.html` markup. Errors go in a `role="alert"` region.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: home page upload, multi-part transposing, preview`.

---

### Task 9: Print and download

**Files:**
- Create: `src/pages/print.ts`, `tests/e2e/output.spec.ts`
- Modify: `src/pages/home.ts`, `src/styles/site.css` (`@media print`)

**Interfaces:**
- Consumes: Task 6 `serialize`, `partFileName`, `zipParts`, `downloadBlob`; Task 7 `renderScore`.
- Produces: `printParts(parts: { title: string; xml: string }[], paper: 'Letter' | 'A4'): Promise<void>`.
  - It renders each part into a hidden `#print-root` with `page: paper === 'A4' ? 'A4_P' : 'Letter_P'`, adds a header line per part ("{title}: {new instrument} (from {original})"), then calls `window.print()`.
  - Print CSS hides everything but `#print-root`, puts `break-before: page` on each part after the first, and adds page numbers through `@page { @bottom-center { content: counter(page) } }`. Where `@page` margin boxes aren't supported, the page number is left out.

**Buttons** (below the tabs): "Print this part", "Print all", "Download this part" and "Download all (.zip)". The two "all" buttons appear only when two or more targets are ticked.
- **Paper select:** Letter or A4. The default is Letter when `navigator.language` is `en-US`, `en-CA`, `es-MX` or `fr-CA`, otherwise A4. It is remembered as `bt:paper`.
- **Zip name:** `"{title} - transposed parts.zip"`.

- [ ] **Step 1: Write the failing e2e tests:**

```ts
test('download one part and all parts', async ({ page }) => {
  /* upload trumpet, tick alto + horn */
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this part' }).click()]);
  expect(one.suggestedFilename()).toBe('Ode to Joy - E-flat Alto Sax.musicxml');
  const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download all (.zip)' }).click()]);
  const zip = await JSZip.loadAsync(fs.readFileSync(await all.path()));
  expect(Object.keys(zip.files)).toHaveLength(2);
});
test('print all lays out two parts on separate pages', async ({ page }) => {
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print all' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-root .print-part')).toHaveCount(2);
  const pdf = await page.pdf({ format: 'Letter' }); expect(pdf.length).toBeGreaterThan(10_000);
});
```

- [ ] **Step 2: Run** `npm run e2e -- tests/e2e/output.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `print.ts`, the buttons and the print CSS.
- [ ] **Step 4: Run the same command.** Expected: PASS. Open the PDF from the test once and check that the header and parts look right.
- [ ] **Step 5: Commit** with the message `feat: print and download parts`.

---

### Task 10: Quick reference page and key chart

**Files:**
- Create: `src/pages/reference.ts`, `src/pages/keychart.ts`, `tests/e2e/reference.spec.ts`, `tests/unit/keychart.test.ts`
- Modify: `reference.html`

**Interfaces:**
- Consumes: Tasks 1–2. VexFlow is now imported from the npm package (`import { Flow } from 'vexflow'`), not a CDN.
- Produces: `keyChart(): { concert: string; cells: { id: string; key: string }[] }[]`. It has 12 rows of concert keys, ordered C, D♭, D, E♭, E, F, G♭, G, A♭, A, B♭, B. Each cell is the written key, respelled where needed.

**Port the prototype's behaviour:** the two staves with letter names, keyboard input, example tunes, octave control, the play buttons, Copy notes, the all-instrument table, and the "how this one works" text. Replace the prototype's inline math with the shared modules.

The key chart sits below the converter and has a "Print key chart" button, which prints the table only, landscape, on one page.

- [ ] **Step 1: Write the failing tests:**

```ts
// keychart.test.ts
test('concert B♭ row', () => { const r = keyChart().find(r => r.concert === 'B♭ major')!; expect(cell(r, 'tpt')).toBe('C major'); expect(cell(r, 'asax')).toBe('G major'); expect(cell(r, 'hn')).toBe('F major'); });
test('concert E row respells alto', () => expect(cell(keyChart().find(r => r.concert === 'E major')!, 'asax')).toBe('D♭ major'));
test('12 rows, no key past 6', () => { const c = keyChart(); expect(c).toHaveLength(12); /* every cell's fifths within ±6 */ });
// reference.spec.ts
test('prototype behaviour survives the port', async ({ page }) => {
  await page.goto('/reference.html');
  await expect(page.getByText('B♭ Trumpet to E♭ Alto Sax: move every note a perfect 5th up')).toBeVisible();
  await page.getByLabel('Rewrite for').selectOption('tuba'); await expect(page.locator('#dstS svg')).toBeVisible();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/keychart.test.ts && npm run e2e -- tests/e2e/reference.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `reference.ts`, `keychart.ts` and the `reference.html` markup.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: quick reference page and printable key chart`.

---

### Task 11: Help page, deploy and README

**Files:**
- Modify: `help.html`
- Create: `.github/workflows/deploy.yml`, `README.md`, `tests/e2e/help.spec.ts`

**Help page sections** (each `<h2>` has the `id` shown in brackets):

1. **Exporting MusicXML** (`export`). One short numbered list per program:
   - MuseScore 4: File → Export → MusicXML
   - Finale: File → Export → MusicXML
   - Sibelius: File → Export → MusicXML
   - Dorico: File → Export → MusicXML
   - Noteflight: Score → Export → MusicXML

   Each says to pick "uncompressed" or ".mxl" (either works).
2. **Have a PDF?** (`pdf`). The steps:
   1. Free option A: MuseScore → File → Import PDF.
   2. Free option B: Audiveris (desktop).
   3. Check the notes against the original. Every converter makes mistakes.
   4. Export MusicXML and upload it on the home page.

   Include the spec's accuracy table:

   | Source | Typical result |
   |---|---|
   | PDF exported from notation software | Very good |
   | Clean scan | Good |
   | Phone photo | Fair |
   | Handwritten or heavily marked | Poor |

   Then one line naming the paid options PlayScore 2, ScanScore, SmartScore and Soundslice, "listed without recommendation".
3. **What is concert pitch?** (`concert`). Three short paragraphs and the trumpet, alto sax and flute example.
4. **Privacy** (`privacy`). "Your files never leave your device. Everything happens in your browser. We don't use accounts, cookies or tracking. The site remembers only your last settings, on your own device."

**Deploy:** `deploy.yml` runs `npm ci && npm test && npm run build` on pushes to `main` and publishes `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages`. The README says to enable Pages under Settings → Pages → Source: GitHub Actions, and covers how to run the project, the test commands, and where real-export fixtures go.

- [ ] **Step 1: Write the failing e2e test:**

```ts
test('help sections and deep links', async ({ page }) => {
  for (const id of ['export', 'pdf', 'concert', 'privacy']) { await page.goto('/help.html#' + id); await expect(page.locator('#' + id)).toBeInViewport(); }
  await expect(page.locator('#pdf ~ table, #pdf + * table').first()).toContainText('Phone photo');
});
test('home error links reach help', async ({ page }) => { /* upload part.pdf → click "Have a PDF?" link → URL ends #pdf */ });
```

- [ ] **Step 2: Run** `npm run e2e -- tests/e2e/help.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Write** `help.html`, `deploy.yml` and `README.md`. Make the home page's error messages link to `help.html#export` and `help.html#pdf`.
- [ ] **Step 4: Run** `npm test && npm run e2e`. Expected: everything PASSES, including `shell.spec.ts` (still no outside requests).
- [ ] **Step 5: Commit** with the message `feat: help page, deploy workflow, README`.
