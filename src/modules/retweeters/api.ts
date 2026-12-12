import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/IQ43ps3iEcdrGV_OL1QaRw/Retweeters
// https://api.x.com/graphql/FQIXdktv9wYNU469zW7SNw/tweetRetweetersQuery
export const RetweetersInterceptor = timelineInterceptor(['Retweeters', 'tweetRetweetersQuery']);
