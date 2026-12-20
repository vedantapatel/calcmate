import { test, expect } from '@playwright/test';

test.describe('UMIYA AIRCONDITIONER Smoke & Health Checks', () => {
  test('health endpoint returns ok', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.status).toBe('ok');
    expect(json.app).toBe('UMIYA AIRCONDITIONER');
  });

  test('login page renders branding and form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByText('UMIYA AIRCONDITIONER')).toBeVisible();
    await expect(page.getByPlaceholder('name@umiyaac.com')).toBeVisible();
  });

  test('dashboard loads cleanly', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('UMIYA AIRCONDITIONER').first()).toBeVisible();
    await expect(page.getByText('Copper Pipe Length Calculator')).toBeVisible();
  });
});
