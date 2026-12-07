# Band Transposer

A free website where band directors and students rewrite band sheet music for other instruments. Upload a MusicXML file, pick the part and the instruments you want, then preview, print or download the new parts. A quick-reference page and a Help page (how to export MusicXML) are included.

## Privacy promise

Your files never leave your device. Everything happens in the browser. There are no accounts, cookies or tracking, no outside requests are made when pages load, and the site remembers only your last settings (in local storage on your own device). An end-to-end test checks that no page loads anything from another origin.

## Run it

You need Node.js 22.

```
npm ci
npm run dev
```

Open the address Vite prints. `npm run build` makes the site in `dist/`.

## Tests

```
npm test        # unit tests (Vitest)
npm run e2e     # browser tests (Playwright), on a desktop and a phone-sized screen
```

The e2e tests build the site and serve it on port 4173. They need a Chromium browser. If Playwright's own browser is not installed, point `CHROMIUM_PATH` at one:

```
CHROMIUM_PATH=/path/to/chrome npm run e2e
```

### Real-export fixtures

Put MusicXML files exported from real programs (MuseScore, Finale, Sibelius, Dorico, Noteflight) in `tests/fixtures/real/`. They help check that the site copes with what each program actually writes. Small hand-made files live in `tests/fixtures/`.

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` runs `npm ci`, `npm test` and `npm run build` on every push to `master`, then publishes `dist/`. Publishing waits only for the unit tests and the build.

`.github/workflows/ci.yml` runs on every push and pull request: the unit tests and build in one job, and the browser tests (`npx playwright install --with-deps chromium`, then `npm run e2e`) in another. The browser tests are their own check, so a flaky browser run never blocks publishing.

To turn publishing on once: in the GitHub repository go to Settings → Pages → Source and choose **GitHub Actions**. The next push to `master` publishes the site.

## Folder layout

- `index.html`, `reference.html`, `help.html`: the three pages (Vite multi-page site)
- `src/pages/`: page scripts (home, reference, printing, shared header and fonts)
- `src/music/`: instruments and the transposing rules
- `src/musicxml/`: loading, splitting out parts, transposing and saving MusicXML
- `src/render/`: drawing the sheet music preview
- `src/styles/`: shared CSS
- `tests/unit/`, `tests/e2e/`, `tests/fixtures/`: tests and sample files
- `docs/`: specs and plans

## Planned: Stage 2

Reading PDFs and photos of sheet music directly is planned future work. For now, the Help page shows how to convert a PDF to MusicXML with free tools.

## Licence

Not chosen yet (`UNLICENSED` in `package.json`).
