import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/Aj1nGkALq99Xg3XI0OZBtw/SearchTimeline
// https://api.x.com/graphql/XsRMEJ5fXcrv9awLIccAFg/SearchByRawQuery
export const SearchTimelineInterceptor = timelineInterceptor([
  'SearchTimeline',
  'SearchByRawQuery',
]);
