import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/8sK2MBRZY9z-fgmdNpR3LA/TweetDetail
// https://twitter.com/i/api/graphql/a8M2LqEB5TwbW_eDrsmcDA/ModeratedTimeline
// https://api.x.com/graphql/eUIipX7J_7DRvbYyeq8CwA/TweetDetail
// https://api.x.com/graphql/edbpV3XmLpa8a984JH5cjA/hiddenRepliesModeratedTimelineQuery
const TweetDetailInterceptor = timelineInterceptor([
  'TweetDetail',
  'ModeratedTimeline',
  'hiddenRepliesModeratedTimelineQuery',
]);

export default class TweetDetailModule extends Extension {
  name = 'TweetDetailModule';

  type = ExtensionType.TWEET;

  intercept() {
    return TweetDetailInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
