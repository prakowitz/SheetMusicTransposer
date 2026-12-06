import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const FIX = 'tests/fixtures';
const DRAW_FAIL = "We couldn't draw this part. The file may use something we don't support yet.";

const upload = (page: Page, name: string, text: string) =>
  page.setInputFiles('input[type=file]', { name, mimeType: 'application/xml', buffer: Buffer.from(text) });

test('upload trumpet part, make alto and horn parts', async ({ page }, info) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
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
  await expect(page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true })).toBeChecked();
  await expect(page.getByRole('tab')).toHaveText(['E♭ Alto Sax']);
  await expect(page.locator('.sheet svg').first()).toBeVisible();
});

test('octave control and out-of-range warning', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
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
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await expect(page.getByText('Measure 5: written in D♭ major instead of C♯ major, which sounds the same and is easier to read.')).toBeVisible();
});

test('a part that cannot be drawn shows a message and no stale score', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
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
    const alto = page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true });
    if (!(await alto.isChecked())) await alto.check();
    await expect(page.locator('[role=tabpanel]:not([hidden]) .sheet svg').first(), f).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(DRAW_FAIL), f).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
