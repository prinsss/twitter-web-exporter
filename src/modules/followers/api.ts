import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/rRXFSG5vR6drKr5M37YOTw/Followers
// https://twitter.com/i/api/graphql/kXi37EbqWokFUNypPHhQDQ/BlueVerifiedFollowers
// https://api.x.com/graphql/cJy10eiXU_plLT8nQNeOJQ/followersQuery
// https://api.x.com/graphql/5h0prtf6sLa6rjQq6AotWw/verifiedFollowersQuery
export const FollowersInterceptor = timelineInterceptor([
  'Followers',
  'BlueVerifiedFollowers',
  'followersQuery',
  'verifiedFollowersQuery',
]);
