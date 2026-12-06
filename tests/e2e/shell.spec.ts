import { test, expect } from '@playwright/test';

test('every page loads with nav and no outside requests', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:4173')) outside.push(r.url());
  });
  for (const p of ['/', '/reference.html', '/help.html']) {
    await page.goto(p);
    await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(3);
    await expect(page.locator('nav a[aria-current="page"]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(outside).toEqual([]);
});
