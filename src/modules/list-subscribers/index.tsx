import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/B9F2680qyuI6keStbcgv6w/ListSubscribers
// https://api.x.com/graphql/-HMe0KBOT_TeoSzEhj9kDw/listSubscribersQuery
const ListSubscribersInterceptor = timelineInterceptor(['ListSubscribers', 'listSubscribersQuery']);

export default class ListSubscribersModule extends Extension {
  name = 'ListSubscribersModule';

  type = ExtensionType.USER;

  intercept() {
    return ListSubscribersInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
