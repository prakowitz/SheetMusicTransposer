# Real-file fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix six problems found by running three real MuseScore exports (piano scores) through the live site.

**Architecture:** Small changes to the existing engine (`src/music`, `src/musicxml`) and the per-target tab (`src/pages/home-tab.ts`). No new dependencies.

**Tech Stack:** TypeScript, Vite, Vitest (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-band-transposer-design.md` (Stage 1). Anti-goal that drives this plan: "Wrong notes presented as right", and parts that are needlessly hard for a student to read.

## Global Constraints

- Every pitch change must keep the sounding pitch exactly (all-pairs test in `tests/unit/allpairs.test.ts` must still pass).
- Downloads and print use the unmarked part; the red range colour (#C4122F) is preview only.
- Plain language for students; no theory jargon beyond concert pitch, key signature, octave, clef, staff.
- No requests to other origins. No new dependencies.
- Copyrighted real files are not committed. Fixtures are small hand-written MusicXML in `tests/fixtures/`.
- Run: `npx vitest run`, `npx tsc --noEmit`, `npm run build`, and `CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npm run e2e`.

## Review Focus

1. A 2-staff piano part rewritten for a single-line instrument: the default must be one staff, and timing in the kept staff must be exact (no shifted beats after removing the other staff's notes).
2. Trombone, euphonium, bassoon from treble-clef source: no G clef left in the output.
3. A key that lands on exactly 6 sharps or 6 flats: the spelling with fewer double sharps/flats wins; sounding pitch unchanged; the user is told when the key was respelled.
4. A long piece far outside the range: the range notice stays short (a few lines), never a list of 80 measure numbers.
5. A part named "Piano" with no `<transpose>` detects as Concert pitch without the user picking.

---

### Task 1: Engine fixes — piano detection, bass-clef targets, 6-sharp/6-flat keys, split titles

**Files:**
- Modify: `src/music/instruments.ts`, `src/music/keys.ts`, `src/musicxml/transpose.ts`, `src/musicxml/parts.ts`
- Test: `tests/unit/instruments.test.ts`, `tests/unit/keys.test.ts`, `tests/unit/transpose.test.ts`, `tests/unit/parts.test.ts`

**Interfaces:**
- Consumes: existing `detectInstrumentWithReason`, `planForKey(iv, fifths)`, `transposePart`, `scoreTitle`.
- Produces: same signatures. `planForKey` may gain an optional third parameter (see step 3); existing callers unchanged.

- [ ] **Step 1: Piano is concert pitch.** Give the `concert` instrument name matches: `piano`, `pno` (word, with or without a period), `keyboard`, `organ`, `harpsichord`, `c score`/`concert`. Tests: "Piano", "Pno.", "Piano 1", "Keyboard", "Organ" detect as `concert` with transpose null and with transpose {0,0}; none of the existing instrument-name tests change result; "Piano" with a -2 transpose returns the transpose fallback and `mismatch: true`.
- [ ] **Step 2: Bass-clef targets lose treble clef.** In `transpose.ts`, `bsn`, `tbn` and `euph` use the bass rule (a G clef becomes F4; F and C clefs, including tenor clef, stay as written), like `tuba`, `sbass`, `timp`. `concert` and `marimba` keep all clefs. Tests: a part with G2 clefs on both staves → trombone, euphonium, bassoon: every clef is F4; a trombone part with F4 and C4 (tenor) → euphonium keeps F4 and C4; G2 → concert stays G2; rests on changed staves lose display-step/display-octave (existing rule).
- [ ] **Step 3: At exactly 6 sharps or 6 flats, fewer double accidentals wins.** When a key region's new key is +6 or -6 (e.g. D♯ minor / E♭ minor, F♯ major / G♭ major), choose the enharmonic spelling (±6 ↔ ∓6, moving the interval one diatonic step as `planForKey` already does past 6) that gives fewer notes with alter ±2 in that region (the notes after that `<key>` until the next `<key>` for the same staff). Tie: keep today's result. Report a switch in `respelledKeys` like any other respelling (written = the key before the switch, shown = the key used). Tests: C♯ minor (4♯) melody containing B♯ (leading note) and F𝄪 → B♭ clarinet gives E♭ minor (-6), no alter 2, sounding pitches equal, one `respelledKeys` entry; a 6♯ result with no double accidentals either way stays 6♯ with no entry; key change mid-part where only the second region hits 6: only the second region switches.
- [ ] **Step 4: Titles split into pieces are joined.** In `scoreTitle`, the credit used contributes all of its `<credit-words>` joined in order (text concatenated, then whitespace collapsed and trimmed), so `"Sonate No. 14, "` + `"Moonlight"` → `"Sonate No. 14, Moonlight"`. Work-title and movement-title still win. Test it.
- [ ] **Step 5: Run unit tests, tsc, build; commit.**

### Task 2: Choose a staff (right hand / left hand / both) for multi-staff parts

**Files:**
- Modify: `src/musicxml/parts.ts` (new pure function), `src/pages/home-tab.ts`
- Test: `tests/unit/parts.test.ts`, `tests/unit/home-tab.test.ts`, `tests/e2e/home.spec.ts`, new fixture `tests/fixtures/piano-two-staves.musicxml`

**Interfaces:**
- Consumes: `TabSource { part, from }`, `bestOctaveShift`, `transposePart`.
- Produces: `staffCount(part: Document): number` (the `<staves>` value, default 1) and `keepStaff(part: Document, staff: number): Document` (a copy holding only that staff, as a 1-staff part) in `parts.ts`.

- [ ] **Step 1: `keepStaff` tests.** Fixture: 2-staff piano part, 3 measures, 3/4, staff 1 G2 and staff 2 F4, with `<backup>`, chords, a tie, a direction on each staff and one with no staff, a staff-2 note in voice 1 (cross-staff). Assertions on `keepStaff(part, 2)`: no `<staves>` (or value 1); only the staff-2 clef, without `number`; keys/clefs/staff-details with another `number` removed, the kept one's `number` removed; no `<staff>` children left; directions for staff 1 removed, staff-less directions kept; every kept note starts at the same time offset in its measure as in the source (compute onsets from duration/backup/forward and compare); each measure's total time unchanged. Same for `keepStaff(part, 1)`. A 1-staff part is returned unchanged (as a copy).
- [ ] **Step 2: Implement `keepStaff`.** Walk each measure tracking time. Remove notes on other staves; for a removed non-chord, non-grace note put a `<forward><duration>d</duration></forward>` in its place so later events keep their offsets. Keep `<backup>`. Drop forwards/directions/harmony/figured-bass whose `<staff>` is another staff. In `<attributes>` and `<print>`, drop children whose `number` is another staff and strip `number` from the kept ones; remove `<staves>` and `<part-symbol>`.
- [ ] **Step 3: Staff choice in the tab.** When the source part has 2 or more staves, each tab shows a "Staff" select before "Octave". For 2 staves the options read "Upper staff (right hand)", "Lower staff (left hand)", "Both staves"; for more staves "Staff 1", "Staff 2", …, "All staves". Default: `concert` and `marimba` → both/all; every other target → upper staff. Changing it re-runs the best octave fit (and resets the octave to it) and redraws. A 1-staff source shows no Staff select. Unit test in `home-tab.test.ts`; e2e in `home.spec.ts` with the new fixture: Flute tab defaults to upper staff and its download has no `<staves>`; choosing "Both staves" gives a download with 2 staves; Concert tab defaults to both.
- [ ] **Step 4: Run all checks; commit.**

### Task 3: Short, useful range notice

**Files:**
- Modify: `src/musicxml/range.ts` (`summarizeRange`), `src/pages/home-tab.ts` (caller)
- Test: `tests/unit/range.test.ts`, existing e2e that read the notice

**Interfaces:**
- Produces: `summarizeRange(list, inst, total: number): string` (total = pitched notes in the part).

- [ ] **Step 1: Tests and implementation.** Copy, exactly:
  - First sentence: `{n} of {total} notes are {above|below|outside} the usual {Instrument} range (about).` (1 note: `1 of {total} notes is …`).
  - Measures, with runs of consecutive numbers joined by an en dash: `Measures 1–10, 12, 31–33.` (one: `Measure 12.`). At most 6 groups; past that: `Measures 1–10, 12–55, 57–58, 60–66, 68, 70–75 and 9 more.` (the count is measures, not groups). Non-numeric measure numbers (e.g. "X1") are their own group.
  - When more than a quarter of the notes are out of range, add: `This part goes far outside what a {Instrument} usually plays. Try another octave or staff, or choose a different instrument.`
  - Tests cover each line, the singular forms, the 6-group cap, the quarter rule at 25% (no) and just above (yes).
- [ ] **Step 2: Update the caller, any e2e expecting the old text; run all checks; commit.**
