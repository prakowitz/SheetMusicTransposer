# Band Transposer: Stage 1 design

Date: 2026-12-06
Status: draft for approval (revised: multiple target parts, PDF walkthrough)

## Intent

A free website that band directors and students at any school can use to rewrite music for a different band instrument so that it sounds the same. Example: a trumpet part rewritten for alto sax, with new notes and a new key signature.

The site covers three kinds of input, built in two stages:

1. **Quick reference.** Type or click in notes and see them transposed. This exists today as a prototype (`index.html`).
2. **Notation software files (MusicXML).** Upload a part or score exported from MuseScore, Finale, Sibelius, Dorico or Noteflight. Get back the transposed part, with rhythms and markings, to print or download.
3. **PDF and printed music.** Stage 2, with its own design. Stage 1 must leave room for it (see "Room for Stage 2").

Stage 1 is items 1 and 2.

## Who it's for and what that requires

- **Users:** band directors, and students in middle school, high school and college.
- **Free, with no account or sign-in.** Many students are under 13.
- **Works in a school browser.** That includes Chromebooks, iPads and locked-down school PCs. Nothing to install.
- **Private by design.** Uploaded files never leave the user's device. There is no server, no analytics that record file contents, and no cookies beyond remembering settings in local storage. This keeps district privacy reviews (FERPA, COPPA) simple.
- **Usable by a student with no help.** Plain language, not theory jargon. The music terms a band student knows (concert pitch, key signature, octave) are fine.

## Goals

- **Upload a MusicXML file** (`.musicxml`, `.xml`, or compressed `.mxl`). This can be a single part or a full score.
  - For a full score, pick which part to transpose.
- **Detect the original instrument.** Use the file's own transposition data (MusicXML `<transpose>`) and the part name. Let the user correct it.
- **Pick one or more target instruments** from the band instrument list. For example, from a trumpet part, make alto sax, F horn and B♭ clarinet parts in one go, to cover missing players.
  - Each target gets its own octave choice and range check.
- **Transpose correctly.** That means:
  - notes
  - key signatures, including key changes mid-piece
  - accidentals, recalculated per measure
  - chord symbols, if present
  - clef, where the target instrument reads a different clef (for example, trombone part to trumpet: bass clef to treble)
- **Choose the octave.** Show notes outside the target instrument's usual range. Offer an octave up or down for the whole part.
- **Keep keys readable.** Respell keys of more than 6 sharps or flats to the enharmonic key (C♯ major becomes D♭ major), the way band publishers do. Tell the user when this happens.
- **See the result** as engraved music on screen.
- **Print it,** or save it as a PDF through the browser's print dialog. Print layout: letter or A4, part name and instrument at the top, page numbers.
  - With several targets: print one part, or "Print all", where each part starts on a new page.
- **Download the transposed MusicXML** so it can be reopened and edited in notation software.
  - With several targets: one part, or all parts as a `.zip` of separate MusicXML files, one per instrument. This is my call: separate files open as separate parts in every notation app, and JSZip is already a dependency.
- **"Have a PDF?" walkthrough on the Help page.** Until Stage 2 exists, users with a PDF can:
  1. Convert it with MuseScore (free: File → Import PDF) or Audiveris (free desktop app).
  2. Check the notes against the original.
  3. Export MusicXML and upload it here.
  - Include the accuracy table: notation-software PDF very good, clean scan good, phone photo fair, handwritten poor.
  - Name the paid options (PlayScore 2, ScanScore, SmartScore, Soundslice) without endorsing one.
- **All-instrument quick reference** as a first-class page: the key-signature chart for every instrument, and the type-in note converter from the prototype.

## Non-goals (Stage 1)

- Reading PDFs, scans or photos (Stage 2).
- Opening native notation files directly (`.mscz`, `.musx`, `.sib`, `.dorico`). The site explains how to export MusicXML from each program instead.
- Editing the music beyond the octave choice. It is not a notation editor.
- Accounts, saving files on a server, sharing links to files.
- Playback of whole uploaded scores. The quick reference keeps its simple note playback.
- Arranging decisions such as splitting parts or rewriting out-of-range passages note by note.

## Anti-goals (would make it a failure even if it "works")

- **Wrong notes presented as right.** A wrong pitch or a wrong key signature handed to a student is worse than an error message.
  - Anything the site can't handle is shown plainly: unsupported elements, odd transpositions, a parse failure. It is never silently dropped.
- **Anything that makes a teacher hesitate to share it with students.** That means sign-up walls, ads, tracking, or uploads leaving the device.
- **Needing a fast computer or a new browser** to be usable. It must run well on a low-end Chromebook.

## Constraints

- Static site only: HTML, CSS and JavaScript served from free static hosting. No backend in Stage 1.
- Browsers: current Chrome (ChromeOS included), Safari (iPadOS included), Edge and Firefox.
- Must work offline once loaded. Nice to have, not required.
- Open-source libraries with permissive licences only (MIT, BSD, Apache).

## Approaches considered

Chosen at the planning level: **C. Build in stages.**

| Approach | Summary | Trade-off |
|---|---|---|
| A. Website plus PDF-reading server now | Static site plus an Audiveris music-reading server | Proven free reader, but a $10–25 a month server and the hardest work up front |
| B. Website plus AI reading now | Static site plus an AI vision API for PDFs | Better on messy photos, but uneven results and per-page cost with no ceiling |
| **C. Stage it (chosen)** | Ship the free static site first (reference plus MusicXML). Add PDF reading second, probably with A. | Useful on day one, nothing to run, and the hard part is tested on its own |

### Stage 1 technical approach (builder's call, recorded here)

- **Language and build:** TypeScript, built with Vite into plain static files. No UI framework is needed: the screens are simple, and plain DOM code keeps the bundle small for Chromebooks. A small framework such as Preact is acceptable if the builder finds it clearer.
- **Rendering:** OpenSheetMusicDisplay (OSMD, BSD-3). It draws MusicXML in the browser and handles page layout for printing.
- **Transposition:** our own module working directly on the MusicXML document, not OSMD's built-in transpose. This keeps one tested engine that drives both the screen and the downloaded file.
  - It generalises the prototype's interval logic: diatonic steps plus semitones, line-of-fifths key math, enharmonic key respelling.
- **Compressed `.mxl` files:** JSZip (MIT).
- **Hosting:** GitHub Pages, with Netlify or Cloudflare Pages as alternatives. The owner needs an account on the chosen host. The domain name is decided later.

## Design

### Pages

1. **Transpose a file** (home page)
   - Drop or choose a file.
   - Pick the part (if it's a score).
   - Confirm the original instrument, pick the target instrument, and pick the octave.
   - Preview, then Print and Download.
2. **Quick reference**
   - The prototype's converter: two staves, keyboard input, example tunes, all-instrument table.
   - A printable one-page key chart: every instrument's written key for each of the 12 concert keys. Directors post this on the band room wall.
3. **Help**
   - How to export MusicXML from MuseScore, Finale, Sibelius, Dorico and Noteflight.
   - "Have a PDF?" walkthrough (see Goals).
   - What concert pitch means.
   - Privacy statement: files never leave your device.

Text sketch of the home page:

```
 Band Transposer                      [Transpose a file] [Quick reference] [Help]
 ┌──────────────────────────────────────────────────────────────┐
 │  Drop a MusicXML file here, or choose a file                 │
 │  (.musicxml, .xml, .mxl — exported from your notation app)   │
 └──────────────────────────────────────────────────────────────┘
 Part:  [ Trumpet 1 ▾ ]   Written for: [ B♭ Trumpet ▾ ] (detected)
 Rewrite for:  ☑ E♭ Alto Sax  ☑ F Horn  ☑ B♭ Clarinet  [+ add instrument]
 [ Alto Sax ] [ F Horn ] [ Clarinet ]      ← one tab per new part
 Octave (Alto Sax): [−1] [Same] [+1]
 ⚠ 4 notes are above the usual alto sax range (measures 12, 31)
 ┌──────────── preview of the selected part ─────────────────────┐
 │  Alto Sax (from Trumpet 1)          Concert B♭ → written G    │
 │  [ engraved music ... ]                                       │
 └───────────────────────────────────────────────────────────────┘
        [ Print this part ] [ Print all ] [ Download this part ] [ Download all (.zip) ]
```

### Instrument table

Shared by every page. Each entry has:

- name
- clef
- transposition (diatonic steps and semitones from written to sounding)
- approximate written range for school players

Start from the prototype's 21 instruments. Add common doublings that appear in band libraries: alto clarinet, contra-alto and contrabass clarinet, cornet, flugelhorn, mellophone, E♭ horn (older charts), and timpani and mallets at concert pitch.

The ranges are guidance only and are labelled "about".

### Transposition engine (the core, and the riskiest part)

**Input:** a MusicXML part, the source transposition, the target transposition, and an octave shift.

**Output:** a new MusicXML part with each of these handled:

- **Pitches:** move every `<pitch>` (step, alter, octave) by the interval. Unpitched percussion is left alone, and so are rests.
- **Key signatures:** move every `<key>` by the same interval in fifths.
  - If the result has more than 6 sharps or flats, respell to the enharmonic key, and respell the notes to match.
  - Keys with no tonal centre (atonal, or an explicit `<key-step>` list) are left untouched and reported.
- **Accidentals:** recalculate `<accidental>` display per measure, per staff, using the new key signature and normal carry-through rules.
  - Keep cautionary accidentals where the original had them.
  - Handle tied notes across barlines.
- **Chord symbols:** move `<harmony>` root and bass steps.
- **Transposition marking:** update the `<transpose>` element, so notation software knows the new instrument's transposition and concert-pitch view stays correct.
- **Clef:** where the target's clef differs from the source's, replace `<clef>` elements. Mid-piece clef changes are allowed for instruments that use them (bassoon, euphonium).
- **Part name:** update it, for example "Alto Sax (from Trumpet 1)".
- **Everything else** passes through untouched: dynamics, articulations, lyrics, slurs.

**Testing:** a set of known-correct examples checked automatically.

- Every pair of instruments in the table, on a chromatic scale in all 15 keys.
- Fixture files exported from MuseScore and Finale, covering ties across barlines, grace notes, multiple voices, key changes, chord symbols and double sharps or flats.

### Range check

After transposing, find notes outside the target's range and list them by measure number. Mark them in the preview. Suggest the octave shift that puts the most notes in range.

### Print

Print uses a print stylesheet plus OSMD's page layout. It has a header with the title, the part, and the original and new instruments, and a footer with page numbers.

### Privacy and data

- No network requests after the page loads, except the fonts and libraries bundled with the site itself.
- Settings (last target instrument, octave) are kept in local storage only.
- No analytics in Stage 1. If counting visits is wanted later, use a cookie-free counter that records only page views.

### Accessibility

- Keyboard-usable controls throughout.
- Readable at 200% zoom.
- Colour is never the only warning signal: out-of-range notes are also listed in text.

## Room for Stage 2 (PDF reading)

- The transposition engine takes MusicXML. A PDF reader therefore only has to produce MusicXML, and everything downstream is shared.
- Stage 2 adds a "Check the notes" step between reading and transposing, because music reading makes mistakes.
- The home page's file picker should accept PDF and images from the start. It should say PDF reading is coming soon and link to the "Have a PDF?" walkthrough, so the entry point doesn't move.

## Left to the builder

- File layout, module boundaries, test runner (Vitest is the obvious fit with Vite).
- Exact visual design. It should carry the prototype's look (red header, music paper, Instrument Sans and Serif) unless something better serves classrooms.
- Whether to move the prototype's VexFlow staff onto OSMD, or keep VexFlow for the quick reference.
- Order of implementation, within the plan.

## Decisions for the owner later (do not block building)

- Site name and domain.
- Which host account to publish under.
- Whether to add a cookie-free visit counter.
