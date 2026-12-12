import { TestBed } from '@angular/core/testing';
import { ToasterService } from '@kingdom-apps/common-ui';
import { MockProvider } from 'ng-mocks';
import { of } from 'rxjs';

import { Territory, TerritoryIcon } from '../../../../../models/territory';
import { TerritoryNote } from '../../../../../models/territory-note';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { UserStateService } from '../../../../state/user.state.service';
import { TerritoryNoteRepositoryMock, userMockBuilder } from '../../../../../test/mocks';
import {
  NOTE_SAVE_ERROR_MESSAGE,
  summarizeNotes,
  TERRITORY_NOTES_BACKUP_MIME_TYPE,
  TerritoryNotesBO,
} from './territory-notes.bo';

const note = (territoryId: string, text: string, updatedAt: string): TerritoryNote => ({
  territoryId,
  text,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt,
});

const territory = (id: string): Territory => ({
  id,
  city: 'Campinas',
  address: `Rua ${id}`,
  note: '',
  congregationId: 'C1',
  icon: TerritoryIcon.MAN,
});

describe('TerritoryNotesBO', () => {
  let bo: TerritoryNotesBO;
  let noteRepository: TerritoryNoteRepository;
  let territoryRepository: jest.Mocked<TerritoryRepository>;
  let userState: UserStateService;

  const configureTestingModule = () =>
    TestBed.configureTestingModule({
      providers: [
        TerritoryNotesBO,
        UserStateService,
        { provide: TerritoryNoteRepository, useClass: TerritoryNoteRepositoryMock },
        MockProvider(TerritoryRepository, { getByIds: jest.fn(), getByIdsFromCache: jest.fn() }),
      ],
    });

  beforeEach(() => {
    configureTestingModule();

    bo = TestBed.inject(TerritoryNotesBO);
    noteRepository = TestBed.inject(TerritoryNoteRepository);
    territoryRepository = TestBed.inject(TerritoryRepository) as jest.Mocked<TerritoryRepository>;
    userState = TestBed.inject(UserStateService);

    userState.setUser(null);
    TestBed.tick();
  });

  it('loads the notebook as soon as it is created', () => {
    TestBed.resetTestingModule();
    configureTestingModule();

    TestBed.inject(TerritoryNoteRepository).save(note('T-SEED', 'nota', '2026-12-01T00:00:00.000Z'));

    expect(TestBed.inject(TerritoryNotesBO).notes()).toHaveLength(1);
  });

  it('keeps the same device notebook when signing in or out', () => {
    bo.saveNote('T1', 'nota do visitante');

    expect(noteRepository.getAll()).toHaveLength(1);

    userState.setUser(userMockBuilder({ id: 'USER-1' }));
    TestBed.tick();

    expect(bo.getNote('T1')?.text).toBe('nota do visitante');

    userState.setUser(null);
    TestBed.tick();

    expect(bo.getNote('T1')?.text).toBe('nota do visitante');
    expect(noteRepository.getAll()).toHaveLength(1);
  });

  it('saves a note keeping its creation date, and removes it when the text is empty', () => {
    bo.saveNote('T1', '  primeira versão  ');
    const createdAt = bo.getNote('T1')?.createdAt;

    expect(bo.getNote('T1')).toEqual(expect.objectContaining({ territoryId: 'T1', text: 'primeira versão' }));

    bo.saveNote('T1', 'segunda versão');

    expect(bo.getNote('T1')).toEqual(expect.objectContaining({ territoryId: 'T1', text: 'segunda versão', createdAt }));

    bo.saveNote('T1', '   ');

    expect(bo.getNote('T1')).toBeUndefined();
    expect(noteRepository.getAll()).toEqual([]);
  });

  it('toasts and keeps the notebook unchanged when the note cannot be saved', () => {
    const toaster = TestBed.inject(ToasterService);
    const error = jest.spyOn(toaster, 'error').mockImplementation(() => undefined);
    jest.spyOn(noteRepository, 'save').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    bo.saveNote('T1', 'nota');

    expect(error).toHaveBeenCalledWith(NOTE_SAVE_ERROR_MESSAGE);
    expect(bo.getNote('T1')).toBeUndefined();
  });

  it('emits the cached territories first and keeps them when the server omits one', () => {
    territoryRepository.getByIdsFromCache.mockReturnValue(of([territory('T1'), territory('T2')]));
    territoryRepository.getByIds.mockReturnValue(of([{ ...territory('T2'), address: 'Rua T2 nova' }]));

    const emissions: Territory[][] = [];
    bo.loadNoteTerritories(['T1', 'T2']).subscribe((territories) => emissions.push(territories));

    expect(emissions).toEqual([
      [territory('T1'), territory('T2')],
      [territory('T1'), { ...territory('T2'), address: 'Rua T2 nova' }],
    ]);
  });

  it('builds a backup file named after the export date', () => {
    const { blob, fileName } = bo.createBackup();

    expect(blob.type).toBe(TERRITORY_NOTES_BACKUP_MIME_TYPE);
    expect(fileName).toMatch(/^ministry-maps-notas-\d{4}-\d{2}-\d{2}\.mmnotes$/);
  });

  it('reads a backup file back and rejects anything that is not one', () => {
    const backup = {
      kind: 'territory-notes',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      notes: [note('T1', 'nota', '2026-12-01T00:00:00.000Z')],
    };

    expect(bo.parseBackup(JSON.stringify(backup))).toEqual(backup);
    expect(() => bo.parseBackup('isso não é json')).toThrow();
    expect(() => bo.parseBackup(JSON.stringify({ ...backup, kind: 'outro' }))).toThrow();
    expect(() => bo.parseBackup(JSON.stringify({ ...backup, notes: [{ text: 'sem território' }] }))).toThrow();
    expect(() =>
      bo.parseBackup(JSON.stringify({ ...backup, notes: [{ ...note('T1', 'nota', 'ontem'), updatedAt: 'ontem' }] })),
    ).toThrow();
  });

  it('replaces every note of the notebook when a backup is restored', () => {
    bo.saveNote('T1', 'nota antiga');

    bo.restore({
      kind: 'territory-notes',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      notes: [note('T2', 'nota do backup', '2026-12-01T00:00:00.000Z')],
    });

    expect(bo.notes().map((n) => n.territoryId)).toEqual(['T2']);
    expect(noteRepository.getAll().map((n) => n.territoryId)).toEqual(['T2']);
  });

  it('summarizes how many notes there are and when the last one changed', () => {
    expect(summarizeNotes([])).toEqual({ count: 0, lastUpdatedAt: null });
    expect(
      summarizeNotes([note('T1', 'a', '2026-12-01T10:00:00.000Z'), note('T2', 'b', '2026-12-03T10:00:00.000Z')]),
    ).toEqual({ count: 2, lastUpdatedAt: '2026-12-03T10:00:00.000Z' });
  });
});
