import { test, expect } from '@playwright/test';

// Demo account created by `npm run seed` (see the root README).
const ADMIN = { email: 'admin@roadgrid.in', password: 'Admin@12345' };

test.describe('Login', () => {
  // These tests check the login form itself, so start logged OUT
  // (overrides the saved admin session from playwright.config.ts).
  test.use({ storageState: { cookies: [], origins: [] } });

  test('admin can sign in and sees the dashboard', async ({ page }) => {
    // Arrange: open the app
    await page.goto('/');

    // Act: fill the form the way a user would
    await page.getByLabel('Email').fill(ADMIN.email);
    await page.getByLabel('Password').fill(ADMIN.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    // Assert: we landed on the dashboard
    await expect(page.getByRole('heading', { name: 'Support Operations Overview' })).toBeVisible();
    await expect(page).toHaveURL(/#\/dashboard/);
  });

  test('wrong password shows an error and stays on login', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('Email').fill(ADMIN.email);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();

    // Check the SPECIFIC error from the server, so this test can't pass by accident
    // (e.g. when the backend is down and the page shows "Failed to fetch" instead).
    await expect(page.getByText('Invalid email or password')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Support Operations Overview' })).toHaveCount(0);
  });
});
