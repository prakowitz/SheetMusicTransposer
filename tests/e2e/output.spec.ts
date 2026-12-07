import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import JSZip from 'jszip';

const FIX = 'tests/fixtures';
const SDD = '.superpowers/sdd/2026-12-06-band-transposer-stage1';

/** Upload the trumpet part and tick alto + horn (opening the family group first on narrow screens). */
async function trumpetToAltoAndHorn(page: Page): Promise<void> {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
  await page.evaluate(() => document.querySelectorAll('#targets details').forEach(d => ((d as HTMLDetailsElement).open = true)));
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await page.getByRole('checkbox', { name: 'F Horn', exact: true }).check();
  await expect(page.getByRole('tab')).toHaveCount(2);
}

test('download one part and all parts', async ({ page }) => {
  await trumpetToAltoAndHorn(page);
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this part' }).click()]);
  expect(one.suggestedFilename()).toBe('Ode to Joy - E-flat Alto Sax.musicxml');
  const text = fs.readFileSync(await one.path(), 'utf8');
  expect(text).toContain('<part-name>E♭ Alto Sax (from Trumpet in B♭)</part-name>');
  const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download all (.zip)' }).click()]);
  expect(all.suggestedFilename()).toBe('Ode to Joy - transposed parts.zip');
  const zip = await JSZip.loadAsync(fs.readFileSync(await all.path()));
  expect(Object.keys(zip.files)).toHaveLength(2);
  expect(Object.keys(zip.files).sort()).toEqual(['Ode to Joy - E-flat Alto Sax.musicxml', 'Ode to Joy - F Horn.musicxml']);
});

test('"all" buttons only with two or more parts', async ({ page }) => {
  await trumpetToAltoAndHorn(page);
  await expect(page.getByRole('button', { name: 'Print all' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'F Horn', exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Print this part' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download this part' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print all' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Download all (.zip)' })).toBeHidden();
});

test('paper size defaults from the language and is remembered', async ({ browser }) => {
  for (const [locale, want] of [['en-US', 'Letter'], ['es-US', 'Letter'], ['en-GB', 'A4']] as const) {
    const ctx = await browser.newContext({ locale });
    const page = await ctx.newPage();
    await trumpetToAltoAndHorn(page);
    await expect(page.getByLabel('Paper')).toHaveValue(want);
    await ctx.close();
  }
  const ctx = await browser.newContext({ locale: 'en-US' });
  const page = await ctx.newPage();
  await trumpetToAltoAndHorn(page);
  await page.getByLabel('Paper').selectOption('A4');
  expect(await page.evaluate(() => localStorage.getItem('bt:paper'))).toBe('A4');
  await page.reload();
  await page.setInputFiles('input[type=file]', `${FIX}/trumpet-ode.musicxml`);
  await expect(page.getByLabel('Paper')).toHaveValue('A4');
  await ctx.close();
});

test('print all lays out two parts on separate pages', async ({ page }, info) => {
  await trumpetToAltoAndHorn(page);
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print all' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-root .print-part')).toHaveCount(2);
  await expect(page.locator('#print-root .print-head')).toHaveText([
    'Ode to Joy: E♭ Alto Sax (from Trumpet in B♭)',
    'Ode to Joy: F Horn (from Trumpet in B♭)',
  ]);
  await expect(page.locator('#print-root .print-part').nth(1)).toHaveCSS('break-before', 'page');
  await expect(page.locator('main')).toBeHidden();
  const pdf = await page.pdf({ format: 'Letter' });
  expect(pdf.length).toBeGreaterThan(10_000);
  if (info.project.name === 'chromium') fs.writeFileSync(`${SDD}/task-9-print.pdf`, pdf);
});

test('print this part prints only the selected part', async ({ page }) => {
  await trumpetToAltoAndHorn(page);
  await page.getByRole('tab', { name: 'F Horn' }).click();
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print this part' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await expect(page.locator('#print-root .print-head')).toHaveText(['Ode to Joy: F Horn (from Trumpet in B♭)']);
  await expect(page.locator('#print-root .print-part svg').first()).toBeAttached();
});

test('a long part runs onto more pages, each page fitting the paper', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'print layout is the same on every screen size');
  const src = fs.readFileSync(`${FIX}/trumpet-ode.musicxml`, 'utf8');
  const measures = src.match(/<measure[\s\S]*<\/measure>/)![0];
  let n = 0;
  const more = Array.from({ length: 30 }, () => measures.replace(/<attributes>[\s\S]*?<\/attributes>/, '')).join('')
    .replace(/<measure number="\d+"/g, () => `<measure number="${(n++) + 9}"`);
  const long = src.replace(/(<\/measure>)(\s*<\/part>)/, `$1${more}$2`);
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'long.musicxml', mimeType: 'application/xml', buffer: Buffer.from(long) });
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print this part' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  const osmdPages = await page.locator('#print-root .print-sheet svg').count();
  expect(osmdPages).toBeGreaterThan(1);
  const pdf = (await page.pdf({ format: 'Letter' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(osmdPages);
});

test('a part that cannot be taken out of the score clears the old part and blocks printing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // P2's body is wrapped where the part extractor does not look for it.
  const src = fs.readFileSync(`${FIX}/band-score.musicxml`, 'utf8')
    .replace('<part id="P2">', '<wrapper><part id="P2">')
    .replace(/(<part id="P2">[\s\S]*?<\/part>)/, '$1</wrapper>');
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'odd.musicxml', mimeType: 'application/xml', buffer: Buffer.from(src) });
  await expect(page.getByLabel('Written for')).toHaveValue('flute');
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('#targets details').forEach(d => (d.open = true)));
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  await expect(page.locator('.sheet svg').first()).toBeVisible();

  await page.getByLabel('Part', { exact: true }).selectOption('P2');
  await expect(page.locator('#load-error')).toHaveText("We couldn't read this part. Try another part, or export the file again.");
  await expect(page.locator('#load-error')).toHaveAttribute('role', 'alert');
  await expect(page.locator('.sheet svg')).toHaveCount(0);
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print this part' }).click();
  await expect(page.getByRole('status')).toContainText("isn't ready");
  expect(await page.evaluate(() => (window as any).__printed)).toBeUndefined();
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 1000 }).catch(() => null),
    page.getByRole('button', { name: 'Download this part' }).click(),
  ]);
  expect(dl).toBeNull();

  // Back to a good part: the message goes, and the header names the part really used.
  await page.getByLabel('Part', { exact: true }).selectOption('P3');
  await expect(page.locator('#load-error')).toBeHidden();
  await expect(page.locator('.sheet svg').first()).toBeVisible();
  await page.getByRole('button', { name: 'Print this part' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await expect(page.locator('#print-root .print-head')).toHaveText([/E♭ Alto Sax \(from Alto Saxophone\)$/]);
  expect(errors).toEqual([]);
});

test('print clicks are ignored while pages are being prepared, and the print copy is cleared afterwards', async ({ page }) => {
  await trumpetToAltoAndHorn(page);
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = ((window as any).__printed ?? 0) + 1); });
  const one = page.getByRole('button', { name: 'Print this part' });
  const all = page.getByRole('button', { name: 'Print all' });
  // Two quick clicks: the second lands while the first is still drawing.
  const disabled = await page.evaluate(() => {
    const [a, o] = ['print-all', 'print-one'].map(id => document.getElementById(id) as HTMLButtonElement);
    a.click(); a.click(); o.click();
    return [a.disabled, o.disabled];
  });
  expect(disabled).toEqual([true, true]);
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(1);
  await expect(one).toBeEnabled();
  await expect(all).toBeEnabled();
  // On screen the print copy adds no height.
  expect(await page.locator('#print-root').evaluate(e => e.getBoundingClientRect().height)).toBe(0);
  // Leaving print mode clears it.
  await page.emulateMedia({ media: 'print' });
  // Let a frame pass so the page sees the switch to print (media changes are noticed when rendering).
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#print-root .print-part')).toHaveCount(2);
  await page.emulateMedia({ media: 'screen' });
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('print-parts'))).toBe(false);
  await expect(page.locator('#print-root .print-part')).toHaveCount(0);
});

test('a score titled only in its credits uses that title for files and print', async ({ page }) => {
  const src = fs.readFileSync(`${FIX}/trumpet-ode.musicxml`, 'utf8')
    .replace(/<work>[\s\S]*?<\/work>/, '')
    .replace('<part-list>', '<credit page="1"><credit-type>title</credit-type><credit-words>Festive March</credit-words></credit><part-list>');
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'march.musicxml', mimeType: 'application/xml', buffer: Buffer.from(src) });
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('#targets details').forEach(d => (d.open = true)));
  await page.getByRole('checkbox', { name: 'E♭ Alto Sax', exact: true }).check();
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this part' }).click()]);
  expect(one.suggestedFilename()).toBe('Festive March - E-flat Alto Sax.musicxml');
  await page.evaluate(() => { (window as any).print = () => ((window as any).__printed = true); });
  await page.getByRole('button', { name: 'Print this part' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await expect(page.locator('#print-root .print-head')).toHaveText(['Festive March: E♭ Alto Sax (from Trumpet in B♭)']);
});
