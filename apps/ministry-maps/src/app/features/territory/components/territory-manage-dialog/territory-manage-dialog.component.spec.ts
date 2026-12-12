import { TerritoryDialogData, TerritoryManageDialogComponent } from './territory-manage-dialog.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { of } from 'rxjs';
import { TerritoryAlertsBO } from '../../bo/territory-alerts/territory-alerts.bo';
import { TerritoryBO } from '../../bo/territory/territory.bo';
import { TerritoryStatisticsBO } from '../../bo/territory-statistics/territory-statistics.bo';
import { territoryMockBuilder } from '../../../../../test/mocks/models/territory.mock';
import { congregationMock } from '../../../../../test/mocks';
import { MOCK_REPOSITORIES_PROVIDERS } from '../../../../../test/mocks/providers/mock-repositories-providers';

describe('TerritoryManageDialogComponent', () => {
  beforeEach(() =>
    MockBuilder(TerritoryManageDialogComponent, [TerritoryAlertsBO, TerritoryBO, TerritoryStatisticsBO])
      .provide(MOCK_REPOSITORIES_PROVIDERS)
      .provide({
        provide: DialogRef,
        useValue: {},
      })
      .provide({
        provide: DIALOG_DATA,
        useValue: {
          territory: territoryMockBuilder({}),
          cities: congregationMock.cities,
          congregationId: congregationMock.id,
        } as TerritoryDialogData,
      }),
  );

  it('should create', () => {
    const fixture = MockRender(TerritoryManageDialogComponent);

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('warns against personal information in Observação in both create and edit modes', () => {
    const expectedHint = 'Não inclua dados pessoais dos moradores (como nomes, telefones ou informações de saúde).';

    for (const data of [
      { cities: congregationMock.cities, congregationId: congregationMock.id },
      { territory: territoryMockBuilder({}), cities: congregationMock.cities, congregationId: congregationMock.id },
    ]) {
      const fixture = MockRender(
        TerritoryManageDialogComponent,
        {},
        { providers: [{ provide: DIALOG_DATA, useValue: data }] },
      );

      const hint = ngMocks.find(fixture, '[data-testid="territory-note-hint"]').nativeElement as HTMLElement;
      const textarea = ngMocks.find(fixture, '#note').nativeElement as HTMLTextAreaElement;

      expect(hint.textContent?.trim()).toBe(expectedHint);
      expect(textarea.getAttribute('aria-describedby')).toBe(hint.id);
    }
  });

  it('calls territoryBO.updateTerritory when editing a territory', () => {
    const dialogRefMock = { close: jest.fn() };
    const territoryBOMock = { updateTerritory: jest.fn().mockReturnValue(of(undefined)) };

    const fixture = MockRender(
      TerritoryManageDialogComponent,
      {},
      {
        providers: [
          { provide: DialogRef, useValue: dialogRefMock },
          { provide: TerritoryBO, useValue: territoryBOMock },
        ],
      },
    );

    const component = fixture.point.componentInstance;
    component.form.patchValue({
      address: 'Rua das Flores, 123',
    });

    component.handleSubmission();

    expect(territoryBOMock.updateTerritory).toHaveBeenCalledWith(
      expect.objectContaining({
        address: 'Rua das Flores, 123',
      }),
    );
    expect(dialogRefMock.close).toHaveBeenCalled();
  });
});
