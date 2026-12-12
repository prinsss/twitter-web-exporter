import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/lVf2NuhLoYVrpN4nO7uw0Q/Likes
// https://api.x.com/graphql/JC4jKZiUhFNErXNu86ki5g/likesQuery
const LikesInterceptor = timelineInterceptor(['Likes', 'likesQuery']);

export default class LikesModule extends Extension {
  name = 'LikesModule';

  type = ExtensionType.TWEET;

  intercept() {
    return LikesInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
