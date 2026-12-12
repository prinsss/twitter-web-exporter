import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/uPv755D929tshj6KsxkSZg/HomeTimeline
// https://twitter.com/i/api/graphql/70b_oNkcK9IEN13WNZv8xA/HomeLatestTimeline
export const HomeTimelineInterceptor = timelineInterceptor([
  'HomeTimeline',
  'HomeLatestTimeline',
  'HomeLatestTimelineQuery',
]);
