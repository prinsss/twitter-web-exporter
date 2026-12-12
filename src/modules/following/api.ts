import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/iSicc7LrzWGBgDPL0tM_TQ/Following
// https://api.x.com/graphql/HQfhA5FggF_u72aFv58dGg/followingQuery
export const FollowingInterceptor = timelineInterceptor(['Following', 'followingQuery']);
