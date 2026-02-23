import { expect, test } from '@playwright/test';

test.describe('visual regression harness', () => {
  test('captures baseline screenshots for core views', async ({ page }) => {
    test.skip(
      !process.env.RUN_VISUAL_REGRESSION,
      'Set RUN_VISUAL_REGRESSION=1 to capture and enforce visual baselines.'
    );

    await page.goto('/landing');
    await expect(page).toHaveScreenshot('landing-baseline.png', {
      fullPage: true,
      animations: 'disabled',
      maxDiffPixelRatio: 0.005,
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('command-center-baseline.png', {
      fullPage: true,
      animations: 'disabled',
      maxDiffPixelRatio: 0.005,
    });
  });
});
