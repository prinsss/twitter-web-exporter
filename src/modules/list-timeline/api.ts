import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/asz3yj2ZCgJt3pdZEY2zgA/ListLatestTweetsTimeline
// https://api.x.com/graphql/8UfDV1GDhIRzy2LMTwMfZA/ListTimeline
export const ListTimelineInterceptor = timelineInterceptor([
  'ListLatestTweetsTimeline',
  'ListTimeline',
]);
