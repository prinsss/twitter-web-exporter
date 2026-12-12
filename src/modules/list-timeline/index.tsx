import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/asz3yj2ZCgJt3pdZEY2zgA/ListLatestTweetsTimeline
// https://api.x.com/graphql/8UfDV1GDhIRzy2LMTwMfZA/ListTimeline
const ListTimelineInterceptor = timelineInterceptor(['ListLatestTweetsTimeline', 'ListTimeline']);

export default class ListTimelineModule extends Extension {
  name = 'ListTimelineModule';

  type = ExtensionType.TWEET;

  intercept() {
    return ListTimelineInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
