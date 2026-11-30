import { readFileSync } from 'node:fs';
import { request, type APIRequestContext } from '@playwright/test';

export const API_URL = 'http://localhost:4000/api/';
export const ADMIN_STATE = '.auth/admin.json';

/** Every ticket a test creates starts its description with this, so cleanup can find it. */
export const TEST_TICKET_MARKER = 'E2E test:';

/** Reads the admin login token that tests/auth.setup.ts saved from the browser's localStorage. */
function adminToken(): string {
  const state = JSON.parse(readFileSync(ADMIN_STATE, 'utf8'));
  for (const origin of state.origins ?? []) {
    const item = origin.localStorage?.find((i: { name: string }) => i.name === 'roadgrid.auth.token');
    if (item) return item.value;
  }
  throw new Error(`No login token found in ${ADMIN_STATE} — did the setup project run?`);
}

/**
 * An HTTP client that talks to the backend directly (no browser), logged in as admin.
 * Calling the API is much faster than clicking through the UI, so it is the usual
 * way to prepare or clean up test data.
 */
export async function adminApi(): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: API_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${adminToken()}` },
  });
}

/** Permanently deletes one ticket. A 404 is fine: it's already gone. */
export async function deleteTicket(api: APIRequestContext, id: string) {
  const res = await api.delete(`tickets/${encodeURIComponent(id)}`);
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Deleting ticket ${id} failed: ${res.status()} ${await res.text()}`);
  }
}
