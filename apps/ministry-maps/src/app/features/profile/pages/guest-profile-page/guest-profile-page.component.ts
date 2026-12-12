import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CardComponent } from '@kingdom-apps/common-ui';

/**
 * `/profile` for a publisher who is not signed in: only the Personal Notes section is shown,
 * every other profile section needs an account.
 */
@Component({
  selector: 'kingdom-apps-guest-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="container flex flex-col gap-5 h-full">
      <!-- PERSONAL NOTES -->
      <lib-card [customStyle]="{ padding: 0 }">
        <a class="section-link" routerLink="notes" data-testid="profile-notes-link">
          <span class="t-headline4">Minhas notas</span>
          <span class="section-link__chevron" aria-hidden="true"></span>
        </a>
      </lib-card>
    </main>
  `,
  imports: [CardComponent, RouterLink],
})
export class GuestProfilePageComponent {}
