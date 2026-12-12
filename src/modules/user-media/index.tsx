import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/XIHPPDFf0sv_vq-jGY2R6A/UserPhotoTimeline
// https://twitter.com/i/api/graphql/nQtJBz_PX3Dr8Erk3oyhuA/UserVideoTimeline
// https://twitter.com/i/api/graphql/oMVVrI5kt3kOpyHHTTKf5Q/UserMedia # Retired 2026/08
// https://api.x.com/graphql/UnE3vJ5U0y21WabZERKO2w/UserPhotoTimeline
// https://api.x.com/graphql/ivqAy_vtBFDq0Oqj8C5cKw/UserVideoTimeline
const UserMediaInterceptor = timelineInterceptor(['UserPhotoTimeline', 'UserVideoTimeline']);

export default class UserMediaModule extends Extension {
  name = 'UserMediaModule';

  type = ExtensionType.TWEET;

  intercept() {
    return UserMediaInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
