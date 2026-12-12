import { Dialog } from '@angular/cdk/dialog';
import { ReactiveFormsModule } from '@angular/forms';
import { ToasterService } from '@kingdom-apps/common-ui';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';

import { WorkItemComponent } from './work-item.component';
import { territoryMockBuilder } from '../../../../../test/mocks/models/territory.mock';
import { DesignationStatusEnum } from '../../../../../models/enums/designation-status';
import { TerritoryNotesBO } from '../../../territory/bo/territory-notes/territory-notes.bo';
import {
  EMPTY_PERSONAL_NOTE_PLACEHOLDER,
  TerritoryPersonalNoteComponent,
} from '../../../territory/components/territory-personal-note/territory-personal-note.component';
import { AUTOSAVE_DEBOUNCE_MS } from '../../../../shared/constants';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { TerritoryNoteRepositoryMock, TerritoryRepositoryMock } from '../../../../../test/mocks';
const TERRITORY_ID = 'T-WORK-1';
const territory = { ...territoryMockBuilder({ id: TERRITORY_ID }), status: DesignationStatusEnum.PENDING };

describe('WorkItemComponent', () => {
  let noteRepository: TerritoryNoteRepositoryMock;

  beforeEach(() => {
    noteRepository = new TerritoryNoteRepositoryMock();
  });

  beforeEach(() =>
    MockBuilder(WorkItemComponent)
      .keep(TerritoryPersonalNoteComponent)
      .keep(TerritoryNotesBO)
      .keep(ReactiveFormsModule)
      .mock(Dialog)
      .mock(ToasterService)
      .provide({ provide: TerritoryNoteRepository, useFactory: () => noteRepository })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock }),
  );

  const seedNote = (text: string) => {
    const now = new Date().toISOString();
    noteRepository.save({ territoryId: TERRITORY_ID, text, createdAt: now, updatedAt: now });
  };

  it('should create', () => {
    const fixture = MockRender(WorkItemComponent, { territory });

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('omits the Observação subtitle when empty so the city sits right under the address', () => {
    const fixture = MockRender(WorkItemComponent, { territory: { ...territory, note: '' } });
    expect(ngMocks.findAll(fixture, '.work-item__subtitle')).toHaveLength(0);

    fixture.componentRef.setInput('territory', { ...territory, note: 'Jane' });
    fixture.detectChanges();
    expect(ngMocks.formatText(ngMocks.find(fixture, '.work-item__subtitle'))).toContain('Jane');
  });

  it('shows the saved Personal Note on the item without opening Concluir Visita', () => {
    seedNote('Morador pediu para voltar à tarde');
    const fixture = MockRender(WorkItemComponent, { territory });

    const noteRow = ngMocks.find(fixture, '[data-testid="work-item-note"]');
    expect(ngMocks.formatText(noteRow)).toContain('Morador pediu para voltar à tarde');
    expect(ngMocks.formatText(noteRow)).not.toContain(EMPTY_PERSONAL_NOTE_PLACEHOLDER);

    ngMocks.click(ngMocks.find(fixture, '.territory-personal-note__text'));
    ngMocks.click(ngMocks.find(fixture, '[data-testid="work-item-note-edit"]'));
    fixture.detectChanges();

    expect(ngMocks.findAll(fixture, '[data-testid="work-item-note-input"]')).toHaveLength(1);
    expect(ngMocks.get(Dialog).open).not.toHaveBeenCalled();
  });

  it('shows the placeholder and saves inline edits to the device notebook', () => {
    jest.useFakeTimers();

    try {
      const fixture = MockRender(WorkItemComponent, { territory });
      expect(ngMocks.formatText(fixture)).toContain(EMPTY_PERSONAL_NOTE_PLACEHOLDER);

      ngMocks.click(ngMocks.find(fixture, '[data-testid="work-item-note-edit"]'));
      fixture.detectChanges();

      const textarea = ngMocks.find(fixture, '[data-testid="work-item-note-input"]')
        .nativeElement as HTMLTextAreaElement;
      textarea.value = 'Portão azul';
      textarea.dispatchEvent(new Event('input'));
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);

      expect(noteRepository.getByTerritoryId(TERRITORY_ID)?.text).toBe('Portão azul');
      expect(ngMocks.get(TerritoryNotesBO).getNote(TERRITORY_ID)?.text).toBe('Portão azul');
      expect(ngMocks.get(Dialog).open).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
