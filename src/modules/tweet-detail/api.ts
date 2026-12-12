import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/8sK2MBRZY9z-fgmdNpR3LA/TweetDetail
// https://twitter.com/i/api/graphql/a8M2LqEB5TwbW_eDrsmcDA/ModeratedTimeline
// https://api.x.com/graphql/eUIipX7J_7DRvbYyeq8CwA/TweetDetail
// https://api.x.com/graphql/edbpV3XmLpa8a984JH5cjA/hiddenRepliesModeratedTimelineQuery
export const TweetDetailInterceptor = timelineInterceptor([
  'TweetDetail',
  'ModeratedTimeline',
  'hiddenRepliesModeratedTimelineQuery',
]);
