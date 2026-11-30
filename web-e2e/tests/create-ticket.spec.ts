import { test, expect, type Page } from '@playwright/test';
import { adminApi, deleteTicket, TEST_TICKET_MARKER } from './support/api';

// These tests start already logged in as admin (see tests/auth.setup.ts).
// Seeded customer from `npm run seed`:
const CUSTOMER = 'Balaji Distributors';

/** Opens the "Raise New Complaint" modal from the Tickets page and returns it. */
async function openRaiseTicketModal(page: Page) {
  await page.goto('/#/tickets');
  // The button exists in both the top bar and the Tickets page, so pick the first one.
  await page.getByRole('button', { name: 'Raise New Complaint' }).first().click();

  // Scope every later lookup to the modal, so we never click something behind it.
  const modal = page.locator('.modal-overlay');
  await expect(modal.getByText('Raise New Complaint')).toBeVisible();
  return modal;
}

/** The form labels aren't linked to their inputs, so find the field box by its label text. */
function field(modal: ReturnType<Page['locator']>, label: string) {
  return modal.locator('.field', { hasText: label });
}

test.describe('Create ticket', () => {
  // IDs of tickets created by the current test; deleted again after it finishes.
  let createdTicketIds: string[] = [];

  // Runs after EVERY test, even when the test fails halfway, so no test data is left behind.
  test.afterEach(async () => {
    if (createdTicketIds.length === 0) return;
    const api = await adminApi();
    for (const id of createdTicketIds) await deleteTicket(api, id);
    await api.dispose();
    createdTicketIds = [];
  });

  test('support can raise a complaint and open the new ticket', async ({ page }) => {
    // A unique description, so we can find THIS ticket later (tests run many times).
    const description = `${TEST_TICKET_MARKER} charger stops at 80% — ${Date.now()}`;

    // --- Step 1: search and pick the customer ---
    const modal = await openRaiseTicketModal(page);
    await modal.getByPlaceholder(/Balaji Distributors/).fill('Balaji');
    await modal.getByText(CUSTOMER, { exact: true }).click();

    // --- Step 2: fill the complaint form ---
    await expect(modal.getByText('Customer Information')).toBeVisible();
    await field(modal, 'Registered Charger').locator('select').selectOption({ index: 1 }); // first real charger
    await field(modal, 'Complaint Category').locator('select').selectOption('Charging Failure');
    await field(modal, 'Priority').locator('select').selectOption('High');
    await modal.getByPlaceholder('Describe the issue in detail…').fill(description);
    await modal.getByRole('button', { name: 'Create Ticket' }).click();

    // --- Step 3: confirmation screen ---
    await expect(modal.getByText('Complaint registered successfully')).toBeVisible();
    const ticketId = (await modal.locator('.kv', { hasText: 'Ticket ID' }).locator('.v').innerText()).trim();
    expect(ticketId).not.toBe('');
    createdTicketIds.push(ticketId); // remember it for cleanup
    await expect(modal.locator('.kv', { hasText: 'Complaint' }).locator('.v')).toHaveText('Charging Failure');
    await expect(modal.locator('.kv', { hasText: 'Priority' }).locator('.v')).toHaveText('High');

    // --- Step 4: open the ticket and check it was really saved ---
    await modal.getByRole('button', { name: 'View Ticket' }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${ticketId}`));
    await expect(page.getByText(description)).toBeVisible();
  });

  test('form shows errors when required fields are empty', async ({ page }) => {
    const modal = await openRaiseTicketModal(page);
    await modal.getByPlaceholder(/Balaji Distributors/).fill('Balaji');
    await modal.getByText(CUSTOMER, { exact: true }).click();

    // Clear the charger in case it was auto-selected, then submit an empty form
    await field(modal, 'Registered Charger').locator('select').selectOption('');
    await modal.getByRole('button', { name: 'Create Ticket' }).click();

    await expect(modal.getByText('Select the charger')).toBeVisible();
    await expect(modal.getByText('Select complaint category')).toBeVisible();
    await expect(modal.getByText('Enter complaint description')).toBeVisible();
    // ...and no ticket was created
    await expect(modal.getByText('Complaint registered successfully')).toHaveCount(0);
  });
});
