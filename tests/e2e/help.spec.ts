import { test, expect } from '@playwright/test';

test('help sections and deep links', async ({ page }) => {
  for (const id of ['export', 'pdf', 'concert', 'privacy']) {
    await page.goto('/help.html#' + id);
    await expect(page.locator('#' + id)).toBeInViewport();
  }
  await expect(page.locator('#pdf ~ table, #pdf + * table').first()).toContainText('Phone photo');
  await expect(page.locator('#pdf ~ *').filter({ hasText: 'listed without recommendation' }).first()).toBeAttached();
});

test('home error links reach help', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'part.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
  await page.getByRole('alert').getByRole('link', { name: /Have a PDF\?/ }).click();
  await expect(page).toHaveURL(/help\.html#pdf$/);
  await expect(page.locator('#pdf')).toBeInViewport();

  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'song.mscz', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await page.getByRole('alert').getByRole('link', { name: /Exporting MusicXML/ }).click();
  await expect(page).toHaveURL(/help\.html#export$/);
});
