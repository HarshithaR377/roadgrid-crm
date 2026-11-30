import { test as setup, expect } from '@playwright/test';

// Runs ONCE before the other tests: logs in as admin and saves the browser state
// (the login token in localStorage) to a file. Other tests load that file, so they
// start already logged in instead of filling the login form every time.
export const ADMIN_STATE = '.auth/admin.json';

setup('log in as admin', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill('admin@roadgrid.in');
  await page.getByLabel('Password').fill('Admin@12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Support Operations Overview' })).toBeVisible();

  await page.context().storageState({ path: ADMIN_STATE });
});
