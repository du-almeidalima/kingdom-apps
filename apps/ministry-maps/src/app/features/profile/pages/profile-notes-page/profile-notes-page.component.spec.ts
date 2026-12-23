import { Dialog } from '@angular/cdk/dialog';
import { ReactiveFormsModule } from '@angular/forms';
import { IconButtonComponent, ToasterService } from '@kingdom-apps/common-ui';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { Observable, of, Subject } from 'rxjs';

import { Territory, TerritoryIcon } from '../../../../../models/territory';
import { AUTOSAVE_DEBOUNCE_MS } from '../../../../shared/constants';
import { shareOrDownloadFile } from '../../../../shared/utils/save-file';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { TerritoryNoteRepositoryMock } from '../../../../../test/mocks';
import { TerritoryNotesBO } from '../../../territory/bo/territory-notes/territory-notes.bo';
import { EMPTY_PERSONAL_NOTE_PLACEHOLDER } from '../../../territory/components/territory-personal-note/territory-personal-note.component';
import { TerritoryPersonalNoteComponent } from '../../../territory/components/territory-personal-note/territory-personal-note.component';
import { ProfileNotesPageComponent } from './profile-notes-page.component';

jest.mock('../../../../shared/utils/save-file', () => ({
  shareOrDownloadFile: jest.fn().mockResolvedValue('downloaded'),
}));

const territory = (id: string, mapsLink?: string): Territory => ({
  id,
  city: 'São Paulo',
  address: `Rua ${id}`,
  note: '',
  congregationId: 'C1',
  icon: TerritoryIcon.MAN,
  mapsLink,
});

describe('ProfileNotesPageComponent', () => {
  let noteRepository: TerritoryNoteRepositoryMock;
  let getByIds: jest.Mock;
  let getByIdsFromCache: jest.Mock;

  const seedNote = (territoryId: string, text: string, updatedAt = '2026-01-01T10:00:00.000Z') =>
    noteRepository.save({ territoryId, text, createdAt: updatedAt, updatedAt });

  const render = () => MockRender(ProfileNotesPageComponent);

  const items = (fixture: ReturnType<typeof render>) => ngMocks.findAll(fixture, '[data-testid="profile-note-item"]');

  const noteTextEls = (fixture: ReturnType<typeof render>): HTMLElement[] =>
    ngMocks.findAll(fixture, '.territory-personal-note__text').map((el) => el.nativeElement as HTMLElement);

  const clickEdit = (item: Parameters<typeof ngMocks.find>[0]) => {
    ngMocks.click(ngMocks.find(item, '[data-testid="profile-note-edit"]'));
  };

  const typeIn = (item: Parameters<typeof ngMocks.find>[0], text: string) => {
    const textarea = ngMocks.find(item, '[data-testid="profile-note-input"]').nativeElement as HTMLTextAreaElement;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
  };

  beforeEach(() => {
    jest.mocked(shareOrDownloadFile).mockClear().mockResolvedValue('downloaded');
    noteRepository = new TerritoryNoteRepositoryMock();
    getByIdsFromCache = jest.fn().mockReturnValue(of([]));
    getByIds = jest.fn().mockReturnValue(of([]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() =>
    MockBuilder(ProfileNotesPageComponent)
      .keep(IconButtonComponent)
      .keep(TerritoryNotesBO)
      .keep(TerritoryPersonalNoteComponent)
      .keep(ReactiveFormsModule)
      .mock(Dialog)
      .mock(ToasterService)
      .provide({ provide: TerritoryNoteRepository, useFactory: () => noteRepository })
      .provide({
        provide: TerritoryRepository,
        useFactory: () => ({ getByIds, getByIdsFromCache }) as unknown as TerritoryRepository,
      }),
  );

  it('shows the empty message when the notebook has no Personal Notes', () => {
    const fixture = render();

    expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="profile-notes-empty"]'))).toContain(
      'Você ainda não salvou nenhuma nota.',
    );
    expect(items(fixture)).toHaveLength(0);

    const backupButton = ngMocks.find(fixture, '[data-testid="profile-notes-backup"]')
      .nativeElement as HTMLButtonElement;
    const restoreButton = ngMocks.find(fixture, '[data-testid="profile-notes-restore"]')
      .nativeElement as HTMLButtonElement;
    expect(backupButton.classList.contains('icon-button')).toBe(true);
    expect(backupButton.getAttribute('aria-label')).toBe('Fazer backup');
    expect(backupButton.querySelector('lib-icon')?.getAttribute('icon')).toBe('download-20');
    expect(restoreButton.classList.contains('icon-button')).toBe(true);
    expect(restoreButton.getAttribute('aria-label')).toBe('Restaurar backup');
    expect(restoreButton.querySelector('lib-icon')?.getAttribute('icon')).toBe('cloud-upload-thin');
  });

  it('lists every Personal Note directly with address, city and Maps button, without expand/collapse', () => {
    seedNote('T1', 'Primeira linha\nSegunda linha', '2026-01-01T10:00:00.000Z');
    seedNote('T2', 'Nota mais recente', '2026-01-02T10:00:00.000Z');
    getByIdsFromCache.mockReturnValue(of([territory('T1'), territory('T2', 'https://maps.example/T2')]));
    getByIds.mockReturnValue(of([]));

    const fixture = render();
    fixture.detectChanges();

    const cards = items(fixture);
    expect(cards).toHaveLength(2);
    expect(ngMocks.formatText(cards[0])).toContain('Rua T2');
    expect(ngMocks.formatText(cards[1])).toContain('Rua T1');
    expect(ngMocks.formatText(cards[1])).toContain('São Paulo');
    expect(cards[0].nativeElement.querySelectorAll('[data-testid="profile-note-maps"]')).toHaveLength(1);
    expect(cards[1].nativeElement.querySelectorAll('[data-testid="profile-note-maps"]')).toHaveLength(0);

    // Each card renders the Personal Note component right away, without a chevron/expand button.
    expect(cards[0].nativeElement.querySelectorAll('kingdom-apps-territory-personal-note')).toHaveLength(1);
    expect(fixture.nativeElement.querySelectorAll('[aria-expanded]')).toHaveLength(0);

    const texts = noteTextEls(fixture);
    expect(texts[1].textContent).toBe('Primeira linha\nSegunda linha');
    expect(texts[1].getAttribute('title')).toBe('Primeira linha\nSegunda linha');
  });

  it('shows loading while territories resolve, then not-found for a territory that does not exist', () => {
    const server$ = new Subject<Territory[]>();
    seedNote('T-missing', 'Nota órfã');
    getByIdsFromCache.mockReturnValue(of([]));
    getByIds.mockReturnValue(server$.asObservable());

    const fixture = render();
    fixture.detectChanges();
    expect(ngMocks.formatText(fixture)).toContain('Carregando território…');

    server$.next([]);
    server$.complete();
    fixture.detectChanges();

    expect(ngMocks.formatText(fixture)).toContain('Território não encontrado');
    expect(noteTextEls(fixture)[0].textContent).toBe('Nota órfã');
  });

  it('saves an inline edit on the device without reordering the cards, and removes a cleared note', () => {
    jest.useFakeTimers();
    try {
      seedNote('T1', 'Texto original', '2026-01-01T10:00:00.000Z');
      seedNote('T2', 'Mais recente', '2026-01-02T10:00:00.000Z');
      getByIdsFromCache.mockReturnValue(of([territory('T1'), territory('T2')]));
      const fixture = render();
      fixture.detectChanges();

      const secondCard = items(fixture)[1];
      clickEdit(secondCard);
      fixture.detectChanges();

      const edited = 'Primeira\nSegunda editada';
      typeIn(secondCard, edited);
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      fixture.detectChanges();

      expect(noteRepository.getByTerritoryId('T1')?.text).toBe(edited);
      // Editing must not move the card being edited to the top of the list.
      expect(ngMocks.formatText(items(fixture)[0])).toContain('Rua T2');
      expect(ngMocks.formatText(items(fixture)[1])).toContain('Rua T1');

      clickEdit(secondCard);
      fixture.detectChanges();
      expect(noteTextEls(fixture)[1].textContent).toBe(edited);

      // Emptying removes the note from the notebook without destroying the open editor.
      clickEdit(secondCard);
      fixture.detectChanges();
      typeIn(secondCard, '');
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      fixture.detectChanges();

      expect(noteRepository.getByTerritoryId('T1')).toBeUndefined();
      expect(ngMocks.findAll(secondCard, '[data-testid="profile-note-input"]')).toHaveLength(1);

      clickEdit(secondCard);
      fixture.detectChanges();
      expect(noteTextEls(fixture)[1].textContent).toBe(EMPTY_PERSONAL_NOTE_PLACEHOLDER);
      expect(noteTextEls(fixture)[1].getAttribute('title')).toBeNull();

      // Reopening the page lists only notes still in the notebook.
      const reopened = render();
      reopened.detectChanges();
      expect(items(reopened)).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('replaces the listed notes after restoring a backup', async () => {
    seedNote('T1', 'Nota antiga');
    getByIdsFromCache.mockReturnValue(of([territory('T1')]));
    const fixture = render();
    fixture.detectChanges();
    expect(items(fixture)).toHaveLength(1);

    getByIds.mockReturnValue(of([territory('T3')]));
    jest.spyOn(ngMocks.get(Dialog) as unknown as { open: () => unknown }, 'open').mockReturnValue({
      closed: of(true) as Observable<boolean>,
    });

    const backup = JSON.stringify({
      kind: 'territory-notes',
      version: 1,
      exportedAt: '2026-02-01T00:00:00.000Z',
      notes: [
        {
          territoryId: 'T3',
          text: 'Nota do backup',
          createdAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
    });

    await (
      fixture.point.componentInstance as unknown as {
        previewRestore: (file: { text: () => Promise<string> }) => Promise<void>;
      }
    ).previewRestore({ text: () => Promise.resolve(backup) });
    fixture.detectChanges();

    expect(items(fixture)).toHaveLength(1);
    expect(ngMocks.formatText(items(fixture)[0])).toContain('Rua T3');
    expect(noteTextEls(fixture)[0].textContent).toBe('Nota do backup');
  });

  describe('backup', () => {
    it('delegates Fazer backup to shareOrDownloadFile with the .mmnotes blob and a .txt text/plain alternative', () => {
      seedNote('T1', 'Nota para backup');
      const fixture = render();

      ngMocks.click(ngMocks.find(fixture, '[data-testid="profile-notes-backup"]'));

      expect(shareOrDownloadFile).toHaveBeenCalledTimes(1);
      const [blob, options] = jest.mocked(shareOrDownloadFile).mock.calls[0];
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('application/x-ministry-maps-notes+json');
      expect(options.fileName).toMatch(/^ministry-maps-notas-\d{4}-\d{2}-\d{2}\.mmnotes$/);
      expect(options.shareAlternatives).toEqual([
        { fileName: options.fileName.replace('.mmnotes', '.txt'), type: 'text/plain' },
      ]);
      expect(options.strategy).toBeUndefined();

      const input = ngMocks.find(fixture, '[data-testid="profile-notes-file-input"]').nativeElement as HTMLInputElement;
      expect(input.accept).toContain('.mmnotes');
      expect(input.accept).toContain('.txt');
      expect(input.accept).toContain('application/octet-stream');
    });
  });
});
