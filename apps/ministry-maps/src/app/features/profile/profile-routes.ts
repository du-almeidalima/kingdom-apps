import { Route } from '@angular/router';
import { authGuard, signedInGuard } from '../../core/features/auth/guards/auth.guard';
import { ProfilePageComponent } from './pages/profile-page/profile-page.component';
import { GuestProfilePageComponent } from './pages/guest-profile-page/guest-profile-page.component';
import { ProfileNotesPageComponent } from './pages/profile-notes-page/profile-notes-page.component';
import { ProfileNotificationsPageComponent } from './pages/profile-notifications-page/profile-notifications-page.component';

export const PROFILE_ROUTES: Route[] = [
  // Angular picks the first route that matches, so a signed-out publisher falls through to the guest page.
  { path: '', component: ProfilePageComponent, canMatch: [signedInGuard] },
  { path: '', component: GuestProfilePageComponent },
  { path: 'notes', component: ProfileNotesPageComponent },
  { path: 'notifications', component: ProfileNotificationsPageComponent, canActivate: [authGuard] },
];
