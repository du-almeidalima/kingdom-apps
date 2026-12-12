import { TerritoryNote } from '../../../models/territory-note';
import { TerritoryNoteRepository } from '../../../app/repositories/territory-note.repository';

export class TerritoryNoteRepositoryMock extends TerritoryNoteRepository {
  private readonly notes = new Map<string, TerritoryNote>();

  getAll(): TerritoryNote[] {
    return [...this.notes.values()];
  }

  getByTerritoryId(territoryId: string): TerritoryNote | undefined {
    return this.notes.get(territoryId);
  }

  save(note: TerritoryNote): void {
    this.notes.set(note.territoryId, note);
  }

  remove(territoryId: string): void {
    this.notes.delete(territoryId);
  }

  replaceAll(notes: TerritoryNote[]): void {
    this.notes.clear();
    notes.forEach((note) => this.notes.set(note.territoryId, note));
  }
}
