import { test, expect } from '@playwright/test';

const BASE = 'http://localhost:4173';

test('every page loads with nav and no outside requests', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (new URL(u).origin !== new URL(BASE).origin) outside.push(u);
  });
  for (const p of ['/', '/reference.html', '/help.html']) {
    await page.goto(p);
    await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(3);
    await expect(page.locator('nav a[aria-current="page"]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(outside).toEqual([]);
});
