import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/jcbfqPu_2XMNOwVyGypRhw/UserOriginalsTimeline
// https://twitter.com/i/api/graphql/dRUXRSlEIPlVmPgOQ8Z43g/UserRepliesTimeline
// https://twitter.com/i/api/graphql/bV_DHAIvQ945LAA1-eIIow/UserRepostsTimeline
// https://twitter.com/i/api/graphql/ryXhzHPlD6YJE137gSf7mQ/UserHighlightsTweets
// https://twitter.com/i/api/graphql/H8OOoI-5ZE4NxgRr8lfyWg/UserTweets # Retired 2026/08
// https://twitter.com/i/api/graphql/Q6aAvPw7azXZbqXzuqTALA/UserTweetsAndReplies # Retired 2026/08
// https://api.x.com/graphql/dr_wS8jR_kzpxEpoULBfPw/UserOriginalsTimeline
// https://api.x.com/graphql/czJSolgRCcMejCy8v1yMJg/UserRepliesTimeline
// https://api.x.com/graphql/0_HOBeSCuYhDQcfdimBznA/UserRepostsTimeline
// https://api.x.com/graphql/EYx2aP15nQ1aCWAAUKZdsg/UserHighlightsTweets
// https://api.x.com/graphql/CVr3DkcwX8qkskKH-4H28Q/UserTweets
const UserTweetsInterceptor = timelineInterceptor([
  'UserTweets',
  'UserOriginalsTimeline',
  'UserRepliesTimeline',
  'UserRepostsTimeline',
  'UserHighlightsTweets',
]);

export default class UserTweetsModule extends Extension {
  name = 'UserTweetsModule';

  type = ExtensionType.TWEET;

  intercept() {
    return UserTweetsInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
