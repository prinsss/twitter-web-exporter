import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/IQ43ps3iEcdrGV_OL1QaRw/Retweeters
// https://api.x.com/graphql/FQIXdktv9wYNU469zW7SNw/tweetRetweetersQuery
const RetweetersInterceptor = timelineInterceptor(['Retweeters', 'tweetRetweetersQuery']);

export default class RetweetersModule extends Extension {
  name = 'RetweetersModule';

  type = ExtensionType.USER;

  intercept() {
    return RetweetersInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
