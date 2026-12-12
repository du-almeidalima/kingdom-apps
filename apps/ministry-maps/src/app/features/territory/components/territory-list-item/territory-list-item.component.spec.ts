import { DatePipe } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { DeferBlockState } from '@angular/core/testing';
import { MockBuilder, MockInstance, MockRender, ngMocks } from 'ng-mocks';

import { TerritoryListItemComponent } from './territory-list-item.component';
import { TerritoryDetailsComponent } from '../territory-details/territory-details.component';
import { TerritoryPersonalNoteComponent } from '../territory-personal-note/territory-personal-note.component';
import { TerritoryAlertsBO } from '../../bo/territory-alerts/territory-alerts.bo';
import { TerritoryBO } from '../../bo/territory/territory.bo';
import { TerritoryStatisticsBO } from '../../bo/territory-statistics/territory-statistics.bo';
import { TerritoryNotesBO } from '../../bo/territory-notes/territory-notes.bo';
import { VisitOutcomeToIconPipe } from '../../../../shared/pipes/visit-outcome-to-icon/visit-outcome-to-icon.pipe';
import { VisitOutcomeEnum } from '../../../../../models/enums/visit-outcome';
import { territoryMockBuilder } from '../../../../../test/mocks';

const renderDeferredNote = async (fixture: ReturnType<typeof MockRender<TerritoryListItemComponent>>) => {
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  fixture.detectChanges();
};

describe('TerritoryListItemComponent', () => {
  MockInstance.scope();

  beforeEach(() =>
    MockBuilder(TerritoryListItemComponent, [TerritoryAlertsBO, TerritoryBO, TerritoryStatisticsBO])
      .keep(TerritoryDetailsComponent)
      .keep(TerritoryPersonalNoteComponent, { export: true })
      .keep(ReactiveFormsModule, { export: true })
      .keep(DatePipe)
      .keep(VisitOutcomeToIconPipe),
  );

  const render = (territoryOverrides: Parameters<typeof territoryMockBuilder>[0] = {}, showCity = false) =>
    MockRender(TerritoryListItemComponent, {
      territory: territoryMockBuilder({
        address: 'Rua das Acácias, 45',
        city: 'São Paulo',
        note: 'John',
        peopleQuantity: 3,
        ...territoryOverrides,
      }),
      showCity,
    });

  const titleText = (fixture: ReturnType<typeof render>) =>
    ngMocks.formatText(ngMocks.find(fixture, '.territory-list-item__title'));

  it('should create', () => {
    const fixture = render();

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('shows the address with the people count and Notas: with the Observação below it', () => {
    const fixture = render();

    expect(titleText(fixture)).toContain('Rua das Acácias, 45');
    expect(titleText(fixture)).toContain('3 pessoa(s)');
    expect(titleText(fixture)).not.toContain('John');
    expect(ngMocks.formatText(ngMocks.find(fixture, '.territory-list-item__notes'))).toContain('Notas: John');
  });

  it('omits the Notas line when Observação is empty and puts badges below it', () => {
    const withoutNote = render({ note: '', isBibleStudent: true });
    expect(ngMocks.formatText(ngMocks.find(withoutNote, '.territory-list-item__notes'))).not.toContain('Notas:');
    expect(ngMocks.formatText(ngMocks.find(withoutNote, '.territory-list-item__badges'))).toContain('Estudante');

    const withNote = render({ note: 'John', isBibleStudent: true });
    const notesEl = ngMocks.find(withNote, '.territory-list-item__notes span.t-caption').nativeElement as HTMLElement;
    const badgesEl = ngMocks.find(withNote, '.territory-list-item__badges').nativeElement as HTMLElement;
    expect(notesEl.textContent).toContain('Notas: John');
    expect(notesEl.compareDocumentPosition(badgesEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('appends the city to the address only when showCity is set', () => {
    expect(titleText(render({}, false))).not.toContain('São Paulo');
    expect(titleText(render({}, true))).toContain('São Paulo');
  });

  it('shows Última visita when lastVisit exists and omits it otherwise', () => {
    const withVisit = render({
      lastVisit: new Date(2026, 11, 19),
      recentHistory: [
        { id: 'H1', visitOutcome: VisitOutcomeEnum.SPOKE, isRevisit: false, date: new Date(2026, 11, 19) },
      ],
    });
    expect(ngMocks.formatText(ngMocks.find(withVisit, '.territory-list-item__last-visit'))).toContain(
      'Última visita: 19/12/2026',
    );
    expect(ngMocks.findAll(withVisit, '.territory-list-item__last-visit-icon')).toHaveLength(1);

    const withoutVisit = render({ lastVisit: undefined, recentHistory: [] });
    expect(ngMocks.findAll(withoutVisit, '.territory-list-item__last-visit')).toHaveLength(0);
  });

  it('offers the chevron on every row, defers the Personal Note until expanded, and emits history', async () => {
    const fixture = render({
      recentHistory: [{ id: 'H1', visitOutcome: VisitOutcomeEnum.SPOKE, isRevisit: false, date: new Date(2026, 0, 1) }],
    });
    const emitted = jest.fn();
    fixture.point.componentInstance.history.subscribe(emitted);

    const expand = () => ngMocks.find(fixture, '[data-testid="territory-expand"]');
    expect(expand().nativeElement.getAttribute('aria-expanded')).toBe('false');
    expect(expand().nativeElement.getAttribute('title')).toBe('Mostrar detalhes');
    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(0);

    ngMocks.click(expand());
    fixture.detectChanges();
    await renderDeferredNote(fixture);

    expect(expand().nativeElement.getAttribute('aria-expanded')).toBe('true');
    expect(expand().nativeElement.getAttribute('title')).toBe('Ocultar detalhes');
    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(1);
    expect(
      ngMocks
        .find(fixture, 'kingdom-apps-territory-details')
        .nativeElement.classList.contains('territory-details--expanded'),
    ).toBe(true);

    ngMocks.click(ngMocks.find(fixture, '[data-testid="territory-history"]'));
    expect(emitted).toHaveBeenCalledWith(fixture.point.componentInstance.territory());

    ngMocks.click(expand());
    fixture.detectChanges();
    expect(expand().nativeElement.getAttribute('aria-expanded')).toBe('false');
  });

  it('omits Histórico de visitas inside details when the territory has no recent visits', async () => {
    const fixture = render({ recentHistory: [] });

    ngMocks.click(ngMocks.find(fixture, '[data-testid="territory-expand"]'));
    fixture.detectChanges();
    await renderDeferredNote(fixture);

    expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(1);
    expect(ngMocks.findAll(fixture, '[data-testid="territory-history"]')).toHaveLength(0);
  });

  it('leaves note editing when the details are collapsed and re-expanded', async () => {
    MockInstance(TerritoryNotesBO, 'getNote', () => ({
      territoryId: 'T1',
      text: 'Portão verde',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));
    const fixture = render();

    const expand = () => ngMocks.find(fixture, '[data-testid="territory-expand"]');
    ngMocks.click(expand());
    fixture.detectChanges();
    await renderDeferredNote(fixture);
    ngMocks.click(ngMocks.find(fixture, '[data-testid="territory-note-edit"]'));
    fixture.detectChanges();
    expect(ngMocks.findAll(fixture, '[data-testid="territory-note-input"]')).toHaveLength(1);

    ngMocks.click(expand());
    fixture.detectChanges();
    ngMocks.click(expand());
    fixture.detectChanges();

    expect(ngMocks.findAll(fixture, '[data-testid="territory-note-input"]')).toHaveLength(0);
    expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="territory-note"]'))).toContain('Portão verde');
  });
});
