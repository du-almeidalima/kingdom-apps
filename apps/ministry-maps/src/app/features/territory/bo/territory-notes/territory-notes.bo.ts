import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, concat, map, Observable, of } from 'rxjs';
import { ToasterService } from '@kingdom-apps/common-ui';

import { Territory } from '../../../../../models/territory';
import { TerritoryNote } from '../../../../../models/territory-note';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';

export const TERRITORY_NOTES_BACKUP_MIME_TYPE = 'application/x-ministry-maps-notes+json';
export const TERRITORY_NOTES_BACKUP_EXTENSION = '.mmnotes';

export const NOTE_SAVE_ERROR_MESSAGE = 'Não foi possível salvar a nota neste aparelho.';

const BACKUP_KIND = 'territory-notes';
const BACKUP_VERSION = 1;

export type TerritoryNoteBackup = {
  kind: string;
  version: number;
  exportedAt: string;
  notes: TerritoryNote[];
};

export type TerritoryNotesSummary = {
  count: number;
  /** ISO 8601 of the most recently updated note, or null when there are none. */
  lastUpdatedAt: string | null;
};

export const summarizeNotes = (notes: TerritoryNote[]): TerritoryNotesSummary => ({
  count: notes.length,
  lastUpdatedAt: notes.reduce<string | null>(
    (latest, note) => (!latest || Date.parse(note.updatedAt) > Date.parse(latest) ? note.updatedAt : latest),
    null,
  ),
});

const isIsoDate = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const isTerritoryNote = (value: unknown): value is TerritoryNote => {
  const note = value as TerritoryNote;

  return (
    typeof note?.territoryId === 'string' &&
    note.territoryId.length > 0 &&
    typeof note.text === 'string' &&
    note.text.length > 0 &&
    isIsoDate(note.createdAt) &&
    isIsoDate(note.updatedAt)
  );
};

const mostRecentlyUpdatedFirst = (notes: TerritoryNote[]): TerritoryNote[] =>
  [...notes].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

@Injectable({ providedIn: 'root' })
export class TerritoryNotesBO {
  private readonly noteRepository = inject(TerritoryNoteRepository);
  private readonly territoryRepository = inject(TerritoryRepository);
  private readonly toaster = inject(ToasterService);

  /** Every Personal Note of the device's notebook, most recently updated first. */
  readonly notes = signal<TerritoryNote[]>([]);

  private readonly notesByTerritoryId = computed(() => new Map(this.notes().map((note) => [note.territoryId, note])));

  constructor() {
    // Read on creation so the notes page lists the notebook as soon as it opens.
    this.reloadNotes();
  }

  private reloadNotes(): void {
    this.notes.set(mostRecentlyUpdatedFirst(this.noteRepository.getAll()));
  }

  getNote(territoryId: string): TerritoryNote | undefined {
    return this.notesByTerritoryId().get(territoryId);
  }

  /** Saves the note, or removes it when the text is empty; a failed write is reported with a toast. */
  saveNote(territoryId: string, text: string): void {
    const trimmedText = text.trim();

    try {
      if (trimmedText) {
        const now = new Date().toISOString();

        this.noteRepository.save({
          territoryId,
          text: trimmedText,
          createdAt: this.noteRepository.getByTerritoryId(territoryId)?.createdAt ?? now,
          updatedAt: now,
        });
      } else {
        this.noteRepository.remove(territoryId);
      }

      this.reloadNotes();
    } catch {
      this.toaster.error(NOTE_SAVE_ERROR_MESSAGE);
    }
  }

  /**
   * Territories for Personal Notes, cache first and then server: each emission merges both reads, so a
   * note whose Territory only exists in cache keeps its Territory.
   */
  loadNoteTerritories(ids: string[]): Observable<Territory[]> {
    if (!ids.length) {
      return of([]);
    }

    const byId = new Map<string, Territory>();
    const merge = (territories: Territory[]): Territory[] => {
      territories.forEach((territory) => byId.set(territory.id, territory));

      return [...byId.values()];
    };

    return concat(
      this.territoryRepository.getByIdsFromCache(ids).pipe(catchError(() => of([]))),
      this.territoryRepository.getByIds(ids).pipe(catchError(() => of([]))),
    ).pipe(map(merge));
  }

  createBackup(): { blob: Blob; fileName: string } {
    const exportedAt = new Date().toISOString();
    const backup: TerritoryNoteBackup = {
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      exportedAt,
      notes: this.notes(),
    };

    return {
      blob: new Blob([JSON.stringify(backup, null, 2)], { type: TERRITORY_NOTES_BACKUP_MIME_TYPE }),
      fileName: `ministry-maps-notas-${exportedAt.slice(0, 10)}${TERRITORY_NOTES_BACKUP_EXTENSION}`,
    };
  }

  /** Reads a backup file, rejecting one that is not a notes backup or holds a corrupted note. */
  parseBackup(content: string): TerritoryNoteBackup {
    const parsed = JSON.parse(content) as Partial<TerritoryNoteBackup> | null;

    if (parsed?.kind !== BACKUP_KIND || parsed.version !== BACKUP_VERSION || !Array.isArray(parsed.notes)) {
      throw new Error('Not a Ministry Maps notes backup.');
    }

    return {
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      notes: parsed.notes.map((note) => {
        if (!isTerritoryNote(note)) {
          throw new Error('Corrupted note in the notes backup.');
        }

        return {
          territoryId: note.territoryId,
          text: note.text,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        };
      }),
    };
  }

  /** Replaces every note of the notebook with the backup's. */
  restore(backup: TerritoryNoteBackup): void {
    this.noteRepository.replaceAll(backup.notes);
    this.notes.set(mostRecentlyUpdatedFirst(backup.notes));
  }
}
