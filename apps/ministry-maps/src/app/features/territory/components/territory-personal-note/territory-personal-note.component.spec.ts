import { ReactiveFormsModule } from '@angular/forms';
import { MockBuilder, MockedComponentFixture, MockRender, ngMocks } from 'ng-mocks';

import { AUTOSAVE_DEBOUNCE_MS } from '../../../../shared/constants';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { TerritoryNoteRepositoryMock, TerritoryRepositoryMock } from '../../../../../test/mocks';
import { TerritoryNotesBO } from '../../bo/territory-notes/territory-notes.bo';
import { EMPTY_PERSONAL_NOTE_PLACEHOLDER, TerritoryPersonalNoteComponent } from './territory-personal-note.component';
const TERRITORY_ID = 'T1';

const render = (inputs: Partial<{ territoryId: string; testIdPrefix: string; editingNote: boolean }> = {}) =>
  MockRender(TerritoryPersonalNoteComponent, { territoryId: TERRITORY_ID, ...inputs });

const clickNoteEdit = (fixture: MockedComponentFixture<TerritoryPersonalNoteComponent>, prefix = 'territory') => {
  ngMocks.click(ngMocks.find(fixture, `[data-testid="${prefix}-note-edit"]`));
  fixture.detectChanges();
};

const typeIn = (fixture: MockedComponentFixture<TerritoryPersonalNoteComponent>, text: string) => {
  const textarea = ngMocks.find(fixture, '[data-testid="territory-note-input"]').nativeElement as HTMLTextAreaElement;
  textarea.value = text;
  textarea.dispatchEvent(new Event('input'));
};

describe('TerritoryPersonalNoteComponent', () => {
  beforeEach(() =>
    MockBuilder(TerritoryPersonalNoteComponent)
      .keep(TerritoryNotesBO)
      .keep(ReactiveFormsModule)
      .provide({ provide: TerritoryNoteRepository, useClass: TerritoryNoteRepositoryMock })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock }),
  );

  it('shows a placeholder telling the publisher how to add a note when the notebook has none', () => {
    const fixture = render();

    const text = ngMocks.find(fixture, '.territory-personal-note__text');
    expect(ngMocks.formatText(text)).toContain(EMPTY_PERSONAL_NOTE_PLACEHOLDER);
    expect(text.nativeElement.classList.contains('t-caption')).toBe(true);
    expect(text.nativeElement.classList.contains('territory-personal-note__text--placeholder')).toBe(true);
    expect(ngMocks.find(fixture, '[data-testid="territory-note"]').nativeElement.getAttribute('data-testid')).toBe(
      'territory-note',
    );
  });

  it('renders the saved Personal Note text without placeholder styling', () => {
    const fixture = render();
    ngMocks.get(TerritoryNotesBO).saveNote(TERRITORY_ID, 'Portão verde');
    fixture.detectChanges();

    const text = ngMocks.find(fixture, '.territory-personal-note__text');
    expect(ngMocks.formatText(text)).toContain('Portão verde');
    expect(text.nativeElement.classList.contains('territory-personal-note__text--placeholder')).toBe(false);
  });

  it('puts the full multi-line note in the title attribute and keeps its line breaks in the text', () => {
    const fixture = render();
    const noteText = 'linha 1\nlinha 2\nlinha 3\nlinha 4\nlinha 5';
    ngMocks.get(TerritoryNotesBO).saveNote(TERRITORY_ID, noteText);
    fixture.detectChanges();

    const p = ngMocks.find(fixture, '.territory-personal-note__text').nativeElement as HTMLElement;
    expect(p.textContent).toBe(noteText);
    expect(p.getAttribute('title')).toBe(noteText);

    const placeholderFixture = render({ territoryId: 'T-no-note' });
    expect(
      ngMocks.find(placeholderFixture, '.territory-personal-note__text').nativeElement.getAttribute('title'),
    ).toBeNull();
  });

  it('opens an empty editor when the territory has no note', () => {
    const fixture = render();

    clickNoteEdit(fixture);

    const textarea = ngMocks.find(fixture, '[data-testid="territory-note-input"]').nativeElement as HTMLTextAreaElement;
    expect(textarea.value).toBe('');
  });

  it('turns the note into a textarea holding its text, and back', () => {
    const fixture = render();
    ngMocks.get(TerritoryNotesBO).saveNote(TERRITORY_ID, 'Portão verde');
    fixture.detectChanges();

    clickNoteEdit(fixture);

    const textarea = ngMocks.find(fixture, '[data-testid="territory-note-input"]').nativeElement as HTMLTextAreaElement;
    expect(textarea.value).toBe('Portão verde');

    clickNoteEdit(fixture);

    expect(ngMocks.findAll(fixture, '[data-testid="territory-note-input"]')).toHaveLength(0);
    expect(ngMocks.formatText(fixture)).toContain('Portão verde');
  });

  it('uses the configured testIdPrefix for its elements', () => {
    const fixture = render({ testIdPrefix: 'assign-territory' });

    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note"]')).toHaveLength(1);
    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-edit"]')).toHaveLength(1);

    clickNoteEdit(fixture, 'assign-territory');

    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-input"]')).toHaveLength(1);
  });

  it('saves the note one second after the last keystroke, and removes it when emptied', () => {
    jest.useFakeTimers();

    try {
      const fixture = render();
      clickNoteEdit(fixture);

      const repository = ngMocks.get(TerritoryNoteRepository);
      typeIn(fixture, 'Portão');
      jest.advanceTimersByTime(900);
      typeIn(fixture, 'Portão verde');
      jest.advanceTimersByTime(900);

      expect(repository.getByTerritoryId(TERRITORY_ID)).toBeUndefined();

      jest.advanceTimersByTime(100);

      expect(repository.getByTerritoryId(TERRITORY_ID)?.text).toBe('Portão verde');

      typeIn(fixture, '');
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);

      expect(repository.getByTerritoryId(TERRITORY_ID)).toBeUndefined();
      // Emptying while editing keeps the editor open; the placeholder returns on leaving edit mode.
      expect(ngMocks.findAll(fixture, '[data-testid="territory-note-input"]')).toHaveLength(1);
      clickNoteEdit(fixture);
      expect(ngMocks.formatText(fixture)).toContain(EMPTY_PERSONAL_NOTE_PLACEHOLDER);
    } finally {
      jest.useRealTimers();
    }
  });

  it('saves text typed just before leaving the editor', () => {
    jest.useFakeTimers();

    try {
      const fixture = render();
      clickNoteEdit(fixture);

      typeIn(fixture, 'Portão verde');
      clickNoteEdit(fixture);
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);

      expect(ngMocks.get(TerritoryNoteRepository).getByTerritoryId(TERRITORY_ID)?.text).toBe('Portão verde');
    } finally {
      jest.useRealTimers();
    }
  });
});
