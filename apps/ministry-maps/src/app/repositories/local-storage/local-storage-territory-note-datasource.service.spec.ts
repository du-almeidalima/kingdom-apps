import { TerritoryNote } from '../../../models/territory-note';
import { TERRITORY_NOTES_STORAGE_KEY } from '../../shared/constants';
import { LocalStorageTerritoryNoteDatasourceService } from './local-storage-territory-note-datasource.service';

const note = (territoryId: string, text: string, updatedAt: string): TerritoryNote => ({
  territoryId,
  text,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt,
});

describe('LocalStorageTerritoryNoteDatasourceService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores the whole notebook under the single device storage key', () => {
    const datasource = new LocalStorageTerritoryNoteDatasourceService();

    datasource.save(note('T1', 'nota', '2026-12-01T00:00:00.000Z'));

    expect(Object.keys(localStorage)).toEqual([TERRITORY_NOTES_STORAGE_KEY]);
    expect(datasource.getByTerritoryId('T1')?.text).toBe('nota');

    datasource.remove('T1');
    expect(datasource.getAll()).toEqual([]);
  });

  it('merges legacy guest and per-user keys once, keeping the newest note per territory, and removes them', () => {
    const legacyGuestKey = `${TERRITORY_NOTES_STORAGE_KEY}.guest`;
    const legacyUserKey = `${TERRITORY_NOTES_STORAGE_KEY}.USER-1`;
    localStorage.setItem(
      legacyGuestKey,
      JSON.stringify({
        T1: note('T1', 'mais nova no guest', '2026-12-05T10:00:00.000Z'),
        T2: note('T2', 'só existe no guest', '2026-12-02T10:00:00.000Z'),
      }),
    );
    localStorage.setItem(
      legacyUserKey,
      JSON.stringify({
        T1: note('T1', 'antiga do usuário', '2026-12-03T10:00:00.000Z'),
        T3: note('T3', 'só existe no usuário', '2026-12-03T11:00:00.000Z'),
      }),
    );

    const datasource = new LocalStorageTerritoryNoteDatasourceService();

    expect(datasource.getByTerritoryId('T1')?.text).toBe('mais nova no guest');
    expect(datasource.getByTerritoryId('T2')?.text).toBe('só existe no guest');
    expect(datasource.getByTerritoryId('T3')?.text).toBe('só existe no usuário');
    expect(localStorage.getItem(legacyGuestKey)).toBeNull();
    expect(localStorage.getItem(legacyUserKey)).toBeNull();

    // After migration it only writes to the device key, never recreating legacy keys.
    datasource.save(note('T1', 'edição depois da migração', '2026-12-06T10:00:00.000Z'));
    expect(Object.keys(localStorage)).toEqual([TERRITORY_NOTES_STORAGE_KEY]);
  });

  it('does not touch legacy keys or fail reads when migrating cannot write to storage', () => {
    const legacyKey = `${TERRITORY_NOTES_STORAGE_KEY}.guest`;
    localStorage.setItem(legacyKey, JSON.stringify({ T1: note('T1', 'legada', '2026-12-01T10:00:00.000Z') }));
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    try {
      const datasource = new LocalStorageTerritoryNoteDatasourceService();
      expect(datasource.getAll()).toEqual([]);
      expect(localStorage.getItem(legacyKey)).not.toBeNull();
    } finally {
      setItemSpy.mockRestore();
    }
  });
});
