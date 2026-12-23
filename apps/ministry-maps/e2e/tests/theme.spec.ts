import type { Locator } from '@playwright/test';
import { expect, test } from '../fixtures';
import { ProfilePage } from '../page-objects/profile.page';
import { TerritoriesPage } from '../page-objects/territories.page';
import { TerritoryManageDialogPage } from '../page-objects/territory-manage-dialog.page';

test.describe('Theme & Appearance Settings', () => {
  test.use({ role: 'admin' });

  test('TS-E01: should default to system preference and resolve theme from color-scheme media', async ({
    authenticatedPage: page,
  }) => {
    // Emulate dark media
    await page.emulateMedia({ colorScheme: 'dark' });
    const profilePage = new ProfilePage(page);
    await profilePage.goto();

    await expect(profilePage.appearanceSettings).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');

    // Emulate light media in real time
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'light');
  });

  test('TS-E02 & TS-E03: should allow switching between system, light, and dark themes and persist to localStorage', async ({
    authenticatedPage: page,
  }) => {
    const profilePage = new ProfilePage(page);
    await profilePage.goto();

    // Select Dark
    await profilePage.selectTheme('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');

    const darkStorageValue = await page.evaluate(() => localStorage.getItem('ministry-maps.theme-preference'));
    expect(darkStorageValue).toBe('dark');

    // Select Light
    await profilePage.selectTheme('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'light');

    const lightStorageValue = await page.evaluate(() => localStorage.getItem('ministry-maps.theme-preference'));
    expect(lightStorageValue).toBe('light');

    // Select System
    await profilePage.selectTheme('system');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');

    const systemStorageValue = await page.evaluate(() => localStorage.getItem('ministry-maps.theme-preference'));
    expect(systemStorageValue).toBe('system');
  });

  test('TS-E04: should retain persisted theme on page reload', async ({ authenticatedPage: page }) => {
    const profilePage = new ProfilePage(page);
    await profilePage.goto();

    await profilePage.selectTheme('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');
  });

  test('TS-E05: should sync theme across browser tabs/contexts via storage events', async ({
    authenticatedPage: page,
    context,
  }) => {
    const profilePage = new ProfilePage(page);
    await profilePage.goto();

    // Open second page in same context
    const secondPage = await context.newPage();
    await secondPage.goto('/profile');

    // Change theme on first page to dark
    await profilePage.selectTheme('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Second page should sync to dark
    await expect(secondPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(secondPage.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');

    await secondPage.close();
  });

  test('TS-E06: should apply theme --kui-color-focus ring to input, textarea and select on focus', async ({
    authenticatedPage: page,
  }) => {
    const expectFocusRing = (control: Locator, color: string) =>
      expect(async () => {
        // CDK moves initial focus on open and border-color transitions over 0.2s; retry past both.
        await control.focus();
        await expect(control).toBeFocused();
        expect(
          await control.evaluate((el) => {
            const cs = getComputedStyle(el);
            return {
              outlineColor: cs.outlineColor,
              outlineStyle: cs.outlineStyle,
              outlineWidth: cs.outlineWidth,
              borderColor: cs.borderColor,
            };
          }),
        ).toEqual({
          outlineColor: color,
          outlineStyle: 'solid',
          outlineWidth: '2px',
          borderColor: color,
        });
      }).toPass();

    const territoriesPage = new TerritoriesPage(page);
    await territoriesPage.goto();
    await page.evaluate(() => localStorage.setItem('ministry-maps.theme-preference', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');

    await territoriesPage.addButton.click();
    const dialog = new TerritoryManageDialogPage(page);
    await expect(dialog.dialog).toBeVisible();

    const controls = [dialog.addressInput, dialog.dialog.locator('textarea[lib-input]'), dialog.citySelect];
    for (const control of controls) {
      await expectFocusRing(control, 'rgb(34, 197, 94)'); // dark --kui-color-focus (#22c55e)
    }

    await dialog.cancel();
    await page.evaluate(() => localStorage.setItem('ministry-maps.theme-preference', 'light'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', 'light');

    await territoriesPage.addButton.click();
    await expect(dialog.dialog).toBeVisible();
    await expectFocusRing(dialog.addressInput, 'rgb(7, 171, 59)'); // light --kui-color-focus (#07ab3b)
  });
});
