import { test as teardown, expect } from '@playwright/test';
import { adminApi, deleteTicket, TEST_TICKET_MARKER } from './support/api';

// Runs ONCE after all tests (wired up in playwright.config.ts). It is a safety net:
// `afterEach` in each spec already deletes what that test created, but if a run was
// stopped halfway (Ctrl+C, crash) some test tickets could be left behind. This sweeps
// up every ticket whose description starts with the test marker.
teardown('delete leftover test tickets', async () => {
  const api = await adminApi();

  const res = await api.get('tickets');
  expect(res.ok(), `listing tickets failed: ${res.status()}`).toBeTruthy();
  const tickets: { id: string; description: string }[] = await res.json();

  const leftovers = tickets.filter((t) => t.description?.startsWith(TEST_TICKET_MARKER));
  for (const t of leftovers) await deleteTicket(api, t.id);
  console.log(`[cleanup] deleted ${leftovers.length} leftover test ticket(s)`);

  await api.dispose();
});
