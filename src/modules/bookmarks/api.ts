import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/j5KExFXtSWj8HjRui17ydA/Bookmarks
// https://api.x.com/graphql/TannRTaQLi9TT_tuJUAQAg/BookmarkTimeline
export const BookmarksInterceptor = timelineInterceptor(['Bookmarks', 'BookmarkTimeline']);
