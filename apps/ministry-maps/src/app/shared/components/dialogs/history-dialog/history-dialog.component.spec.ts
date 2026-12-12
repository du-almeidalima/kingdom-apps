import { DatePipe } from '@angular/common';
import { HistoryDialogComponent } from './history-dialog.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TerritoryVisitHistory } from '../../../../../models/territory-visit-history';
import { VisitOutcomeEnum } from '../../../../../models/enums/visit-outcome';

const buildEntry = (over: Partial<TerritoryVisitHistory> = {}): TerritoryVisitHistory => ({
  id: 'visit-1',
  visitOutcome: VisitOutcomeEnum.SPOKE,
  isRevisit: false,
  name: 'Ana Souza',
  date: new Date('2024-03-10T14:30:00.000Z'),
  ...over,
});

describe('HistoryDialogComponent', () => {
  beforeEach(() =>
    MockBuilder(HistoryDialogComponent)
      .keep(DatePipe)
      .provide([
        {
          provide: DialogRef,
          useValue: { close: jest.fn() },
        },
        {
          provide: DIALOG_DATA,
          useValue: [],
        },
      ]),
  );

  const renderWithData = (data: TerritoryVisitHistory[]) =>
    MockRender(HistoryDialogComponent, {}, { providers: [{ provide: DIALOG_DATA, useValue: data }] });

  it('should create', () => {
    const fixture = MockRender(HistoryDialogComponent);

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('renders outcome icon, name title and date subtitle, with Revisita badge only when isRevisit', () => {
    const fixture = renderWithData([
      buildEntry({ id: '1', name: 'Ana Souza', isRevisit: true }),
      buildEntry({ id: '2', name: 'Bruno', isRevisit: false, date: new Date('2023-05-01T10:00:00.000Z') }),
    ]);

    const rows = ngMocks.findAll(fixture, '[data-testid="history-dialog-row"]');
    expect(rows.length).toBe(2);

    const [firstRow, secondRow] = rows.map((r) => r.nativeElement as HTMLElement);
    expect(firstRow.querySelector('.history-dialog__title')?.textContent?.trim()).toBe('Ana Souza');
    expect(firstRow.querySelector('.history-dialog__subtitle')?.textContent?.trim()).toContain('2024');
    expect(firstRow.querySelector('.history-dialog__icon')).toBeTruthy();
    expect(firstRow.textContent).toContain('Revisita');

    expect(secondRow.querySelector('.history-dialog__title')?.textContent?.trim()).toBe('Bruno');
    expect(secondRow.querySelector('.history-dialog__subtitle')?.textContent?.trim()).toContain('2023');
    expect(secondRow.textContent).not.toContain('Revisita');
  });

  it('falls back to Sem nome in the title when name is missing or empty', () => {
    const fixture = renderWithData([
      buildEntry({ id: '1', name: undefined }),
      buildEntry({ id: '2', name: '' }),
      buildEntry({ id: '3', name: 'Maria' }),
    ]);

    const titles = ngMocks.findAll(fixture, '.history-dialog__title');
    expect(titles.map((t) => t.nativeElement.textContent.trim())).toEqual(['Sem nome', 'Sem nome', 'Maria']);
  });

  it('closes the dialog on Fechar', () => {
    const fixture = renderWithData([]);

    ngMocks.click(ngMocks.find(fixture, '[data-testid="history-dialog-close"]'));

    expect(ngMocks.get(fixture, DialogRef).close).toHaveBeenCalledTimes(1);
  });
});
