import { Injectable } from '@angular/core';

import { TerritoryNote } from '../../../models/territory-note';
import { TERRITORY_NOTES_STORAGE_KEY } from '../../shared/constants';
import { TerritoryNoteRepository } from '../territory-note.repository';

const LEGACY_STORAGE_KEY_PREFIX = `${TERRITORY_NOTES_STORAGE_KEY}.`;

@Injectable({ providedIn: 'root' })
export class LocalStorageTerritoryNoteDatasourceService implements TerritoryNoteRepository {
  private migratedLegacy = false;

  getAll(): TerritoryNote[] {
    return Object.values(this.read());
  }

  getByTerritoryId(territoryId: string): TerritoryNote | undefined {
    return this.read()[territoryId];
  }

  save(note: TerritoryNote): void {
    this.write({ ...this.read(), [note.territoryId]: note });
  }

  remove(territoryId: string): void {
    const notes = this.read();

    delete notes[territoryId];
    this.write(notes);
  }

  replaceAll(notes: TerritoryNote[]): void {
    this.write(Object.fromEntries(notes.map((note) => [note.territoryId, note])));
  }

  private read(): Record<string, TerritoryNote> {
    this.migrateLegacyNotebooks();
    return this.readKey(TERRITORY_NOTES_STORAGE_KEY);
  }

  private readKey(key: string): Record<string, TerritoryNote> {
    try {
      const stored = localStorage.getItem(key);

      return stored ? (JSON.parse(stored) as Record<string, TerritoryNote>) : {};
    } catch {
      // Unreadable storage (blocked or corrupted) behaves as an empty notebook.
      return {};
    }
  }

  /** Merges pre-device-key notebooks (`...guest`, `...<uid>`) once, keeping the newest edit per territory. */
  private migrateLegacyNotebooks(): void {
    if (this.migratedLegacy) {
      return;
    }

    try {
      const legacyKeys = Object.keys(localStorage).filter((key) => key.startsWith(LEGACY_STORAGE_KEY_PREFIX));

      if (legacyKeys.length) {
        const merged = this.readKey(TERRITORY_NOTES_STORAGE_KEY);

        for (const key of legacyKeys) {
          for (const note of Object.values(this.readKey(key))) {
            const current = merged[note.territoryId];

            if (!current || Date.parse(note.updatedAt) > Date.parse(current.updatedAt)) {
              merged[note.territoryId] = note;
            }
          }
        }

        this.write(merged);
        legacyKeys.forEach((key) => localStorage.removeItem(key));
      }

      this.migratedLegacy = true;
    } catch {
      // Migration did not complete (e.g. quota/storage unavailable); legacy keys stay untouched and reads still work.
    }
  }

  /** Storage errors (quota, private mode) propagate so the UI can tell the publisher the note was not kept. */
  private write(notes: Record<string, TerritoryNote>): void {
    localStorage.setItem(TERRITORY_NOTES_STORAGE_KEY, JSON.stringify(notes));
  }
}
