import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/uPv755D929tshj6KsxkSZg/HomeTimeline
// https://twitter.com/i/api/graphql/70b_oNkcK9IEN13WNZv8xA/HomeLatestTimeline
const HomeTimelineInterceptor = timelineInterceptor([
  'HomeTimeline',
  'HomeLatestTimeline',
  'HomeLatestTimelineQuery',
]);

export default class HomeTimelineModule extends Extension {
  name = 'HomeTimelineModule';

  type = ExtensionType.TWEET;

  intercept() {
    return HomeTimelineInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
