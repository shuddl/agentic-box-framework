import { expect, test } from '@playwright/test';

test('landing route opens with chat-first flow and preview-first gating', async ({ page }) => {
  await page.goto('/landing');

  await expect(page.getByRole('heading', { name: 'Launch like a product demo, not a form.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unified Goal Composer' })).toBeVisible();

  const beginButton = page.getByRole('button', { name: 'Begin Development' });
  await expect(beginButton).toBeDisabled();

  const input = page.getByPlaceholder(/Describe the application you want to build/i).first();
  await input.fill('Show me a stunning launch experience before spending any build tokens.');
  await page.getByRole('button', { name: 'Show Build Blueprint' }).click();

  await expect(page.getByText(/Estimated token burn before Begin Development: 0/i)).toBeVisible();
  await expect(beginButton).toBeEnabled();
});
