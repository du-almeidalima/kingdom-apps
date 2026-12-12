import { ReactiveFormsModule } from '@angular/forms';
import { DeferBlockState } from '@angular/core/testing';
import { MockBuilder, MockedComponentFixture, MockRender, ngMocks } from 'ng-mocks';

import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { UserStateService } from '../../../../state/user.state.service';
import {
  organizerUserStateServiceMock,
  TerritoryNoteRepositoryMock,
  TerritoryRepositoryMock,
  territoryMockBuilder,
} from '../../../../../test/mocks';
import { TerritoryNotesBO } from '../../bo/territory-notes/territory-notes.bo';
import { TerritoryPersonalNoteComponent } from '../territory-personal-note/territory-personal-note.component';
import { TerritoryDetailsComponent } from './territory-details.component';

const TERRITORY_ID = 'T1';

const render = (
  inputs: Partial<{
    territory: ReturnType<typeof territoryMockBuilder>;
    expanded: boolean;
    testIdPrefix: string;
    canResend: boolean;
  }> = {},
) =>
  MockRender(TerritoryDetailsComponent, {
    territory: territoryMockBuilder({ id: TERRITORY_ID, recentHistory: [] }),
    ...inputs,
  });

/** Renders the deferred Personal Note block so tests can assert against its DOM. */
const renderDeferredNote = async (fixture: MockedComponentFixture<TerritoryDetailsComponent>) => {
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  fixture.detectChanges();
};

describe('TerritoryDetailsComponent', () => {
  beforeEach(() =>
    MockBuilder(TerritoryDetailsComponent)
      .keep(TerritoryPersonalNoteComponent)
      .keep(TerritoryNotesBO)
      .keep(ReactiveFormsModule)
      .provide({ provide: TerritoryNoteRepository, useClass: TerritoryNoteRepositoryMock })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock })
      .provide({ provide: UserStateService, useValue: organizerUserStateServiceMock }),
  );

  it('toggles the host class with the expanded input', () => {
    expect(
      ngMocks
        .find(render({ expanded: false }), 'kingdom-apps-territory-details')
        .nativeElement.classList.contains('territory-details--expanded'),
    ).toBe(false);

    expect(
      ngMocks
        .find(render({ expanded: true }), 'kingdom-apps-territory-details')
        .nativeElement.classList.contains('territory-details--expanded'),
    ).toBe(true);
  });

  it('defers the Personal Note component and the notebook fetch until first expanded', async () => {
    const fixture = render({ expanded: false });
    const repository = ngMocks.get(TerritoryNoteRepository);
    const getAll = jest.spyOn(repository, 'getAll');

    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(0);
    expect(getAll).not.toHaveBeenCalled();

    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();
    await renderDeferredNote(fixture);

    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(1);
    expect(ngMocks.formatText(fixture)).toContain('Adicione uma nota pessoal sobre este território.');
    expect(getAll).toHaveBeenCalled();
  });

  it('keeps the Personal Note component after collapsing once expanded', async () => {
    const fixture = render({ expanded: true });
    await renderDeferredNote(fixture);
    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(1);

    fixture.componentRef.setInput('expanded', false);
    fixture.detectChanges();

    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(1);
  });

  it('hides the history row when recentHistory is empty and renders it when there are visits', () => {
    const withoutVisits = render({ territory: territoryMockBuilder({ id: TERRITORY_ID, recentHistory: [] }) });
    expect(ngMocks.findAll(withoutVisits, '[data-testid="territory-history"]')).toHaveLength(0);

    const withVisits = render({
      territory: territoryMockBuilder({
        id: TERRITORY_ID,
        recentHistory: [{ id: 'H1', visitOutcome: 0, isRevisit: false, date: new Date(2024, 0, 1) }],
      }),
    });
    expect(ngMocks.formatText(ngMocks.find(withVisits, '[data-testid="territory-history"]'))).toContain(
      'Histórico de visitas',
    );
  });

  it('emits historyRequested when Histórico de visitas is clicked', () => {
    const fixture = render({
      territory: territoryMockBuilder({
        id: TERRITORY_ID,
        recentHistory: [{ id: 'H1', visitOutcome: 0, isRevisit: false, date: new Date(2024, 0, 1) }],
      }),
    });
    const emitted = jest.fn();
    fixture.point.componentInstance.historyRequested.subscribe(emitted);

    ngMocks.click(ngMocks.find(fixture, '[data-testid="territory-history"]'));

    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('uses the configured testIdPrefix on the history row and deferred note', async () => {
    const fixture = render({
      testIdPrefix: 'assign-territory',
      expanded: true,
      territory: territoryMockBuilder({
        id: TERRITORY_ID,
        recentHistory: [{ id: 'H1', visitOutcome: 0, isRevisit: false, date: new Date(2024, 0, 1) }],
      }),
    });
    await renderDeferredNote(fixture);

    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note"]')).toHaveLength(1);
    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-edit"]')).toHaveLength(1);
    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-history"]')).toHaveLength(1);
  });

  it('hides the Reenviar row unless canResend is true, and emits resendRequested from it with the icon', () => {
    const withoutResend = render({ testIdPrefix: 'assign-territory' });
    expect(ngMocks.findAll(withoutResend, '[data-testid="assign-territory-resend"]')).toHaveLength(0);

    const withResend = render({ testIdPrefix: 'assign-territory', canResend: true });
    const emitted = jest.fn();
    withResend.point.componentInstance.resendRequested.subscribe(emitted);

    const row = ngMocks.find(withResend, '[data-testid="assign-territory-resend"]');
    expect(ngMocks.formatText(row)).toContain('Reenviar');
    expect(row.nativeElement.querySelector('lib-icon[icon="paper-plane-2"]')).toBeTruthy();

    ngMocks.click(row);
    expect(emitted).toHaveBeenCalledTimes(1);
  });
});
