import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/B9F2680qyuI6keStbcgv6w/ListSubscribers
// https://api.x.com/graphql/-HMe0KBOT_TeoSzEhj9kDw/listSubscribersQuery
export const ListSubscribersInterceptor = timelineInterceptor([
  'ListSubscribers',
  'listSubscribersQuery',
]);
