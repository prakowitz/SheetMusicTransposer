import { test, expect } from '@playwright/test';

test('prototype behaviour survives the port', async ({ page }) => {
  await page.goto('/reference.html');
  await expect(page.getByText('B♭ Trumpet to E♭ Alto Sax: move every note a perfect 5th up')).toBeVisible();
  await page.getByLabel('Rewrite for').selectOption('tuba'); await expect(page.locator('#dstS svg')).toBeVisible();
});

test('defaults, keyboard input, octave, examples and memory', async ({ page }) => {
  await page.goto('/reference.html');
  await expect(page.getByLabel('Written for')).toHaveValue('tpt');
  await expect(page.getByLabel('Rewrite for')).toHaveValue('asax');
  // Ode to Joy, concert B♭: trumpet reads C major, alto G major.
  await expect(page.locator('#srcT')).toContainText('C major');
  await expect(page.locator('#dstT')).toContainText('G major');
  await expect(page.locator('#mid')).toContainText('Both sound in concert B♭ major.');
  await expect(page.locator('#srcS svg')).toBeVisible();
  await expect(page.locator('#srcS svg text').first()).toBeAttached();

  const notes = page.getByLabel('Written notes of the original part');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(notes).toHaveValue('');
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('button', { name: 'D4', exact: true }).click();
  await expect(notes).toHaveValue('C4 D4');
  await expect(page.locator('#steps')).toContainText('C4 becomes G4');
  await page.getByRole('button', { name: 'Delete last note' }).click();
  await expect(notes).toHaveValue('C4');

  // Typed text is shown as text, never as markup.
  await notes.fill('C4 <b>x</b>');
  await expect(page.locator('#warn')).toContainText('Could not read: <b>x</b>');

  await page.getByRole('button', { name: '+1' }).click();
  await expect(page.getByRole('button', { name: '+1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#segHint')).toHaveText('Sounds 1 octave higher than the original.');

  await page.getByRole('button', { name: 'Hot Cross Buns' }).click();
  await expect(notes).not.toHaveValue('C4 <b>x</b>');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Hot Cross Buns' })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bandTransposer') ?? '{}'));
  expect(saved.from).toBe('tpt');
  await expect(notes).toHaveValue(saved.notes);
});

test('swap, the all-instrument table and copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/reference.html');
  await page.getByRole('button', { name: 'Swap instruments' }).click();
  await expect(page.getByLabel('Written for')).toHaveValue('asax');
  await expect(page.getByLabel('Rewrite for')).toHaveValue('tpt');
  await expect(page.locator('#howT')).toHaveText('E♭ Alto Sax to B♭ Trumpet: move every note a perfect 5th down');

  const rows = page.locator('#tbl tbody tr');
  await expect(rows).toHaveCount(30);
  await page.locator('#tbl').getByRole('button', { name: 'F Horn' }).click();
  await expect(page.getByLabel('Rewrite for')).toHaveValue('hn');
  await expect(page.locator('#tbl tr.cur')).toContainText('F Horn');

  await page.getByRole('button', { name: 'Copy notes' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^F Horn \(\S+ major\): /);
});

test('copy failure shows the notes to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } });
  });
  await page.goto('/reference.html');
  await page.getByRole('button', { name: 'Copy notes' }).click();
  await expect(page.locator('#copyMsg')).toContainText('E♭ Alto Sax (G major):');
});

test('key chart and print key chart', async ({ page }) => {
  await page.goto('/reference.html');
  const chart = page.locator('#keychart table');
  await expect(chart.locator('tbody tr')).toHaveCount(12);
  const bb = chart.locator('tbody tr').nth(10);
  await expect(bb.locator('th')).toHaveText('B♭ major');
  await expect(bb.locator('td')).toHaveText(['B♭ major', 'C major', 'G major', 'F major']);
  await expect(chart.locator('thead th')).toHaveText([/^Concert key$/, /^C instruments/, /^B♭ instruments/, /^E♭ instruments/, /^F instruments/]);
  await expect(chart.locator('thead')).toContainText('B♭ Trumpet');
  await expect(chart.locator('thead')).toContainText('E♭ Alto Sax');

  await page.evaluate(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed++; }; });
  await page.getByRole('button', { name: 'Print key chart' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  expect(await page.evaluate(() => document.documentElement.classList.contains('print-keychart'))).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#keychart table')).toBeVisible();
  await expect(page.locator('.converter')).toBeHidden();
  await expect(page.locator('h1')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.converter')).toBeVisible();
});
