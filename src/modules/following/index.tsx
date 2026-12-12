import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/iSicc7LrzWGBgDPL0tM_TQ/Following
// https://api.x.com/graphql/HQfhA5FggF_u72aFv58dGg/followingQuery
const FollowingInterceptor = timelineInterceptor(['Following', 'followingQuery']);

export default class FollowingModule extends Extension {
  name = 'FollowingModule';

  type = ExtensionType.USER;

  intercept() {
    return FollowingInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
