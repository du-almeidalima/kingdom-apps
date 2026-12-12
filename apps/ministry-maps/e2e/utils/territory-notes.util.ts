import type { Page } from '@playwright/test';

import { TERRITORY_NOTES_STORAGE_KEY } from '../../src/app/shared/constants';
import type { TerritoryNote } from '../../src/models/territory-note';

/** Reads the device's Personal Note notebook from localStorage (empty object when none is saved). */
export function storedNotes(page: Page): Promise<Record<string, TerritoryNote>> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), TERRITORY_NOTES_STORAGE_KEY);
}

/**
 * Writes Personal Notes straight into the device notebook's localStorage. Does not reload — callers
 * reload when the page has already injected `TerritoryNotesBO`.
 */
export function writeStoredNotes(page: Page, notes: Record<string, string>): Promise<void> {
  const baseTime = Date.now();
  const notebook = Object.fromEntries(
    Object.entries(notes).map(([territoryId, text], index) => [
      territoryId,
      {
        territoryId,
        text,
        createdAt: new Date(baseTime).toISOString(),
        // Stagger updatedAt by index so cards (most recently updated first) have a deterministic order.
        updatedAt: new Date(baseTime + index * 60_000).toISOString(),
      },
    ]),
  );

  return page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: TERRITORY_NOTES_STORAGE_KEY,
    value: JSON.stringify(notebook),
  });
}

/** LocalStorage keys from the old per-user / guest notebook scheme (`ministry-maps.territory-notes.<suffix>`). */
export function legacyNotebookKeys(page: Page): Promise<string[]> {
  return page.evaluate(
    (prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
    `${TERRITORY_NOTES_STORAGE_KEY}.`,
  );
}
