import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/9guIf-LGAtpDbmM87ErE5A/CommunityTweetsTimeline
// https://twitter.com/i/api/graphql/aCiS_8DM0muPEOJ2s7ZJ0Q/CommunityMediaTimeline
// https://api.x.com/graphql/Kiigr9EebNj-eBneBYw0Pw/communityTimelineQuery
// https://api.x.com/graphql/LjN0VFXGU1NStRyZUEYsQQ/communityTimelineRankedQuery
// https://api.x.com/graphql/DKmS4y90Au1mow_MZWks3A/communityTimelineMediaQuery
export const CommunityTimelineInterceptor = timelineInterceptor([
  'CommunityTweetsTimeline',
  'CommunityMediaTimeline',
  'communityTimelineQuery',
  'communityTimelineRankedQuery',
  'communityTimelineMediaQuery',
]);
