import type { Locator, Page } from '@playwright/test';

/**
 * Page object for `/profile/notes` (`Minhas notas`). Cross-surface Personal Notes inside cards use
 * `item.getByTestId('profile-note-text')` / `profile-note-edit` / `profile-note-input`.
 */
export class ProfileNotesPage {
  readonly heading: Locator;
  readonly list: Locator;
  readonly items: Locator;
  readonly empty: Locator;
  readonly backupButton: Locator;
  readonly restoreButton: Locator;
  readonly fileInput: Locator;

  constructor(public readonly page: Page) {
    this.heading = page.getByTestId('profile-notes-heading');
    this.list = page.getByTestId('profile-notes-list');
    this.items = page.getByTestId('profile-note-item');
    this.empty = page.getByTestId('profile-notes-empty');
    this.backupButton = page.getByTestId('profile-notes-backup');
    this.restoreButton = page.getByTestId('profile-notes-restore');
    this.fileInput = page.getByTestId('profile-notes-file-input');
  }

  async goto(): Promise<void> {
    await this.page.goto('/profile/notes');
  }

  itemByAddress(address: string): Locator {
    return this.items.filter({ hasText: address });
  }
}
