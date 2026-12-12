import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/j5KExFXtSWj8HjRui17ydA/Bookmarks
// https://api.x.com/graphql/TannRTaQLi9TT_tuJUAQAg/BookmarkTimeline
const BookmarksInterceptor = timelineInterceptor(['Bookmarks', 'BookmarkTimeline']);

export default class BookmarksModule extends Extension {
  name = 'BookmarksModule';

  type = ExtensionType.TWEET;

  intercept() {
    return BookmarksInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
