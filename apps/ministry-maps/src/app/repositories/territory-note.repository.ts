import { TerritoryNote } from '../../models/territory-note';

/**
 * Personal Notes are kept only on the device (one notebook per device, regardless of sign-in state) and never
 * sent to the server, so reads and writes are synchronous.
 */
export abstract class TerritoryNoteRepository {
  abstract getAll(): TerritoryNote[];

  abstract getByTerritoryId(territoryId: string): TerritoryNote | undefined;

  abstract save(note: TerritoryNote): void;

  abstract remove(territoryId: string): void;

  /** Replaces the whole notebook — used when a backup file is restored. */
  abstract replaceAll(notes: TerritoryNote[]): void;
}
