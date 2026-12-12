import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/Aj1nGkALq99Xg3XI0OZBtw/SearchTimeline
// https://api.x.com/graphql/XsRMEJ5fXcrv9awLIccAFg/SearchByRawQuery
const SearchTimelineInterceptor = timelineInterceptor(['SearchTimeline', 'SearchByRawQuery']);

export default class SearchTimelineModule extends Extension {
  name = 'SearchTimelineModule';

  type = ExtensionType.TWEET;

  intercept() {
    return SearchTimelineInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
