import { HeaderComponent } from './header.component';
import { MockBuilder, MockProvider, MockRender, ngMocks } from 'ng-mocks';
import { UserStateService } from '../../../state/user.state.service';
import { organizerUserStateServiceMock } from '../../../../test/mocks';

describe('HeaderComponent', () => {
  beforeEach(() => {
    return MockBuilder(HeaderComponent).provide(MockProvider(UserStateService, organizerUserStateServiceMock));
  });

  it('should create', () => {
    const fixture = MockRender(HeaderComponent);
    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('should display profile link/button', () => {
    const fixture = MockRender(HeaderComponent);
    const profileLinkButton = ngMocks.find(fixture, '#profile-link');

    expect(fixture.point.componentInstance.userStateService.isLoggedIn).toBeTruthy();
    expect(profileLinkButton).toBeTruthy();
  });

  it('should display profile link/button when user is not logged in, so guests reach their notes', () => {
    const userService = ngMocks.get(UserStateService);
    userService.setUser(null);
    ngMocks.flushTestBed();

    const fixture = MockRender(HeaderComponent);
    const profileLinkButton = fixture.nativeElement.querySelector('#profile-link');

    expect(fixture.point.componentInstance.userStateService.isLoggedIn).toBeFalsy();
    expect(profileLinkButton).toBeTruthy();
  });
});
