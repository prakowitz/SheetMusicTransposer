import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const FIX = 'tests/fixtures';
const DRAW_FAIL = "We couldn't draw this part. The file may use something we don't support yet.";

const upload = (page: Page, name: string, text: string) =>
  page.setInputFiles('input[type=file]', { name, mimeType: 'application/xml', buffer: Buffer.from(text) });

/** Open every instrument family group (they start closed on narrow screens). */
const openTargets = (page: Page) =>
  page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('#targets details').forEach(d => (d.open = true)));

test('upload trumpet part, make alto and horn parts', async ({ page }, info) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
  await openTargets(page);
  await page.getByLabel('E♭ Alto Sax').check();
  await page.getByLabel('F Horn').check();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('.sheet svg').first()).toBeVisible();
  await expect(page.getByText('All notes fit the usual E♭ Alto Sax range (about).')).toBeVisible();
  // The preview is the new part, not the original (OSMD leaves part names out on narrow screens).
  if (info.project.name !== 'phone') await expect(page.locator('.sheet').first()).toContainText('E♭ Alto Sax');

  // Second tab by keyboard, then it draws too.
  await page.getByRole('tab', { name: 'E♭ Alto Sax' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'F Horn' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'F Horn' })).toBeFocused();
  const horn = page.getByRole('tabpanel', { name: 'F Horn' });
  await expect(horn.locator('.sheet svg')).toBeVisible();
  await expect(horn.getByText('All notes fit the usual F Horn range (about).')).toBeVisible();

  // Untick removes the tab; the remaining tab is selected.
  await page.getByRole('checkbox', { name: 'F Horn', exact: true }).uncheck();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'E♭ Alto Sax' })).toHaveAttribute('aria-selected', 'true');

  // Ticked targets are remembered.
  expect(await page.evaluate(() => localStorage.getItem('bt:targets'))).toBe('["asax"]');
  await page.reload();
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await expect(page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true })).toBeChecked();
  await expect(page.getByRole('tab')).toHaveText(['E♭ Alto Sax']);
  await expect(page.locator('.sheet svg').first()).toBeVisible();
});

test('octave control and out-of-range warning', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  const panel = page.getByRole('tabpanel', { name: 'E♭ Alto Sax' });
  const octave = panel.getByLabel('Octave');
  await expect(octave).toHaveValue('0');
  await expect(octave.locator('option')).toHaveCount(5);
  await octave.selectOption('2');
  await expect(panel.locator('.warn')).toContainText('above the usual E♭ Alto Sax range (about)');
  await expect(panel.locator('.ok')).toHaveCount(0);
  await expect(panel.locator('.sheet svg')).toBeVisible();
});

test('score: pick a part, percussion disabled, unknown instrument asks', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/band-score.musicxml`);
  const part = page.getByLabel('Part', { exact: true });
  await expect(part.locator('option')).toHaveCount(4);
  const perc = part.locator('option[value="P4"]');
  await expect(perc).toBeDisabled();
  await expect(perc).toHaveText('Percussion (percussion, nothing to transpose)');
  await expect(part).toHaveValue('P1');
  await expect(page.getByLabel('Written for')).toHaveValue('flute');
  await part.selectOption('P2');
  await expect(page.getByLabel('Written for')).toHaveValue('cl');

  // A part we can't recognise: nothing preselected, nothing transposed until a choice is made.
  const src = fs.readFileSync(`${FIX}/band-score.musicxml`, 'utf8').replace('<part-name>Flute</part-name>', '<part-name>Melody</part-name>');
  await upload(page, 'melody.musicxml', src);
  await expect(page.getByLabel('Written for')).toHaveValue('');
  await expect(page.getByText("We couldn't tell; please pick")).toBeVisible();
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.locator('.sheet svg')).toHaveCount(0);
  await expect(page.getByRole('tabpanel')).not.toContainText('All notes fit');
  await page.getByLabel('Written for').selectOption('flute');
  await expect(page.locator('.sheet svg').first()).toBeVisible();
  await expect(page.getByText('All notes fit the usual E♭ Alto Sax range (about).')).toBeVisible();
});

const LOAD_ERRORS: [string, string][] = [
  ['song.mscz', 'This looks like a MuseScore file. Export it as MusicXML first (see Help → Exporting MusicXML), then upload that.'],
  ['song.musx', 'This looks like a Finale file.'],
  ['song.sib', 'This looks like a Sibelius file.'],
  ['song.dorico', 'This looks like a Dorico file.'],
  ['part.pdf', 'Reading PDFs and photos is coming soon. For now, you can convert it to MusicXML for free; see Help → Have a PDF?'],
  ['photo.jpg', 'coming soon'],
  ['notes.xml', "This file isn't MusicXML, or it's damaged. Try exporting it again."],
];
for (const [name, text] of LOAD_ERRORS) {
  test(`${name} shows help`, async ({ page }) => {
    await page.goto('/');
    await page.setInputFiles('input[type=file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
    await expect(page.getByRole('alert')).toContainText(text);
  });
}

test('timewise file shows help', async ({ page }) => {
  await page.goto('/');
  await upload(page, 'tw.musicxml', '<?xml version="1.0"?><score-timewise version="4.0"><part-list/></score-timewise>');
  await expect(page.getByRole('alert')).toContainText('This MusicXML file uses an unusual layout (timewise).');
});

test('a bad file after a good one clears the old parts', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await expect(page.locator('.sheet svg').first()).toBeVisible();
  await page.setInputFiles('input[type=file]', { name: 'song.mscz', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toContainText('MuseScore');
  await expect(page.locator('.sheet svg')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('respelled key notice', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/key-change.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('flute');
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await expect(page.getByText('Measure 5: written in D♭ major instead of C♯ major, which sounds the same and is easier to read.')).toBeVisible();
});

test('a part that cannot be drawn shows a message and no stale score', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  const panel = page.getByRole('tabpanel', { name: 'E♭ Alto Sax' });
  await expect(panel.locator('.sheet svg')).toBeVisible();
  // Make the music engraver fail, then change the octave so the part is drawn again.
  await page.evaluate(() => {
    SVGElement.prototype.appendChild = () => { throw new Error('boom'); };
  });
  await panel.getByLabel('Octave').selectOption('1');
  await expect(panel.getByRole('alert')).toHaveText(DRAW_FAIL);
  await expect(panel.locator('.sheet svg')).toHaveCount(0);
});

test('every file in fixtures/real renders without error', async ({ page }) => {
  const dir = path.join(FIX, 'real');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(musicxml|xml|mxl)$/i.test(f)) : [];
  test.skip(files.length === 0, 'no files in tests/fixtures/real');
  test.setTimeout(60_000 + files.length * 30_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  for (const f of files) {
    await page.setInputFiles('input[type=file]', path.join(dir, f));
    await expect(page.locator('#setup'), f).toBeVisible();
    const from = page.getByLabel('Written for');
    if ((await from.inputValue()) === '') await from.selectOption('concert');
    await openTargets(page);
    const alto = page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true });
    if (!(await alto.isChecked())) await alto.check();
    await expect(page.locator('[role=tabpanel]:not([hidden]) .sheet svg').first(), f).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(DRAW_FAIL), f).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('a file whose parts cannot be read shows the not-MusicXML message', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  // The part body is nested where the part reader does not expect it.
  await upload(page, 'odd.musicxml', '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>'
    + '<wrapper><part id="P1"><measure number="1"><note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration></note></measure></part></wrapper></score-partwise>');
  await expect(page.getByRole('alert')).toHaveText("This file isn't MusicXML, or it's damaged. Try exporting it again.");
  await expect(page.locator('#setup')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a file over 20 MB is turned away before reading', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    Blob.prototype.arrayBuffer = function () { (window as any).__read = true; return Promise.reject(new Error('read')); };
  });
  await page.setInputFiles('input[type=file]', { name: 'big.musicxml', mimeType: 'application/xml', buffer: Buffer.alloc(21 * 1024 * 1024, 32) });
  await expect(page.getByRole('alert')).toHaveText('This file is over 20 MB. Try exporting just the part you need.');
  expect(await page.evaluate(() => (window as any).__read)).toBeUndefined();
});

test('dropping a file outside the drop zone does not leave the page', async ({ page }) => {
  await page.goto('/');
  const prevented = await page.evaluate(() => ['dragover', 'drop'].map(type => {
    const e = new DragEvent(type, { bubbles: true, cancelable: true });
    document.querySelector('h1')!.dispatchEvent(e);
    return e.defaultPrevented;
  }));
  expect(prevented).toEqual([true, true]);
});

test('instrument families fold up on phones and count what is ticked', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  const families = page.locator('#targets details');
  await expect(families).toHaveCount(5);
  for (const d of await families.all()) await expect(d).toHaveJSProperty('open', !phone);
  const brass = page.locator('#targets details', { hasText: 'Brass' });
  const woodwinds = page.locator('#targets details', { hasText: 'Woodwinds' });
  if (phone) {
    await woodwinds.locator('summary').click();
    await brass.locator('summary').click();
  }
  await expect(brass.locator('summary')).toHaveText('Brass');
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await page.getByRole('checkbox', { name: 'F Horn', exact: true }).check();
  await page.getByRole('checkbox', { name: 'B♭ Trumpet', exact: true }).check();
  await expect(brass.locator('summary')).toHaveText('Brass (2 ticked)');
  await expect(woodwinds.locator('summary')).toHaveText('Woodwinds (1 ticked)');
  const jump = page.getByRole('link', { name: 'Go to the new parts', exact: true });
  await expect(page.locator('#jump span[aria-hidden=true]')).toHaveText('↓');
  if (phone) {
    await expect(jump).toBeVisible();
    await jump.click();
    await expect(page.getByRole('tab').first()).toBeInViewport();
  } else {
    await expect(jump).toBeHidden();
  }
});

test('a part name that disagrees with its transposition is pointed out', async ({ page }) => {
  await page.goto('/');
  const src = fs.readFileSync(`${FIX}/trumpet-ode.musicxml`, 'utf8').replace('<part-name>Trumpet in B♭</part-name>', '<part-name>Alto Saxophone</part-name>');
  await upload(page, 'odd-name.musicxml', src);
  await expect(page.getByLabel('Written for')).toHaveValue('cl'); // the file's B♭ transposition wins
  await expect(page.locator('#from-note')).toContainText("The part's name and its transposition don't agree. Please check.");
  // A file whose name and transposition agree says nothing of the sort.
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
  await expect(page.locator('#from-note')).not.toContainText("don't agree");
});

test('out-of-range notes are red in the preview, but not in the download', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  const panel = page.getByRole('tabpanel', { name: 'E♭ Alto Sax' });
  await expect(panel.locator('.sheet svg')).toBeVisible();
  await expect(panel.locator('.sheet [fill="#C4122F"], .sheet [stroke="#C4122F"]')).toHaveCount(0);
  await panel.getByLabel('Octave').selectOption('2');
  await expect(panel.locator('.warn')).toContainText('above the usual');
  await expect(panel.locator('.sheet svg')).toBeVisible();
  const RED = ':is([fill="#C4122F"], [stroke="#C4122F"])';
  await expect(panel.locator(`.sheet .vf-notehead${RED}, .sheet .vf-notehead ${RED}`).first()).toBeAttached();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this part' }).click()]);
  expect(fs.readFileSync(await dl.path(), 'utf8')).not.toContain('C4122F');
});

test('range, warnings and drawing status are announced politely', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  const panel = page.getByRole('tabpanel', { name: 'E♭ Alto Sax' });
  const live = panel.locator('[aria-live="polite"]');
  await expect(live).toHaveCount(1);
  await expect(live).toContainText('All notes fit the usual E♭ Alto Sax range (about).');
  await expect(live.locator('.drawing')).toHaveCount(1);
});

test('piano part: choose a staff', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/piano-two-staves.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('concert');
  await openTargets(page);
  await page.getByRole('checkbox', { name: 'Flute', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Concert pitch (C score, piano)', exact: true }).check();

  await page.getByRole('tab', { name: 'Flute' }).click();
  const flute = page.getByRole('tabpanel', { name: 'Flute' });
  await expect(flute.getByLabel('Staff')).toHaveValue('1');
  await expect(flute.getByLabel('Staff').locator('option')).toHaveText(['Upper staff (right hand)', 'Lower staff (left hand)', 'Both staves']);
  await expect(flute.locator('.sheet svg')).toBeVisible();
  const download = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this part' }).click()]);
    return fs.readFileSync((await dl.path())!, 'utf8');
  };
  expect(await download()).not.toContain('<staves>');

  await flute.getByLabel('Staff').selectOption('all');
  await expect(flute.locator('.sheet svg')).toBeVisible();
  expect(await download()).toContain('<staves>2</staves>');

  await page.getByRole('tab', { name: 'Concert pitch (C score, piano)' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Concert pitch (C score, piano)' }).getByLabel('Staff')).toHaveValue('all');
});
