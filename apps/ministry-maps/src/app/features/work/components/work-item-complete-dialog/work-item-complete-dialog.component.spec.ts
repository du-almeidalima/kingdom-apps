import { ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ToasterService } from '@kingdom-apps/common-ui';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';

import { WorkItemCompleteDialogComponent, WorkItemCompleteDialogData } from './work-item-complete-dialog.component';
import { TerritoryNotesBO } from '../../../territory/bo/territory-notes/territory-notes.bo';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { TerritoryNoteRepositoryMock, TerritoryRepositoryMock } from '../../../../../test/mocks';

describe('WorkItemCompleteDialogComponent', () => {
  let noteRepository: TerritoryNoteRepositoryMock;

  beforeEach(() => {
    noteRepository = new TerritoryNoteRepositoryMock();
  });

  beforeEach(() =>
    MockBuilder(WorkItemCompleteDialogComponent)
      .keep(TerritoryNotesBO)
      .keep(ReactiveFormsModule)
      .mock(ToasterService)
      .provide({ provide: TerritoryNoteRepository, useFactory: () => noteRepository })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock })
      .provide({
        provide: DialogRef,
        useValue: {},
      })
      .provide({
        provide: DIALOG_DATA,
        useValue: { territoryId: 'TERRITORY-1' } as WorkItemCompleteDialogData,
      }),
  );

  it('should create', () => {
    const fixture = MockRender(WorkItemCompleteDialogComponent);

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('keeps the Personal Note field in the dialog pre-filled from the device notebook', () => {
    const now = new Date().toISOString();
    noteRepository.save({
      territoryId: 'TERRITORY-1',
      text: 'Nota feita direto no cartão',
      createdAt: now,
      updatedAt: now,
    });

    const fixture = MockRender(WorkItemCompleteDialogComponent);

    const textarea = ngMocks.find(fixture, '[data-testid="work-complete-note"]').nativeElement as HTMLTextAreaElement;
    expect(textarea.value).toBe('Nota feita direto no cartão');
  });
});
