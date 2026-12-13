import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import { User, WithSortIndex } from '@/types';
import { collectTimeline, getGraphQLOperationName } from '@/utils/api';
import logger from '@/utils/logger';

interface CommunityMembersResponse {
  data: {
    communityResults?: {
      result: {
        __typename: 'Community';
        members_slice: {
          items_results: {
            result: User;
          }[];
        };
        moderators_slice: {
          items_results: {
            result: User;
          }[];
        };
      };
    };
  };
}

// https://twitter.com/i/api/graphql/gwNDrhzDr9kuoulEqgSQcQ/membersSliceTimeline_Query
// https://twitter.com/i/api/graphql/hIHwUEnebpLYLqFyZKGbPQ/moderatorsSliceTimeline_Query
// https://api.x.com/graphql/qozKS8N26q5flS1VpFAhfg/communityMembersQuery
// https://api.x.com/graphql/zK_f-cTIVS9gEnsyjJeaGQ/communityModeratorsQuery
export const CommunityMembersInterceptor: Interceptor = (req, res, ext) => {
  const operations = new Set([
    'membersSliceTimeline_Query',
    'moderatorsSliceTimeline_Query',
    'communityMembersQuery',
    'communityModeratorsQuery',
  ]);

  if (!operations.has(getGraphQLOperationName(req.url))) {
    return;
  }

  try {
    const json: CommunityMembersResponse = JSON.parse(res.responseText);
    const result = json.data.communityResults?.result;

    let newData: WithSortIndex<User>[];
    if (result) {
      newData = (result.members_slice ?? result.moderators_slice).items_results
        .map((item) => item.result)
        .filter((user): user is User => user.__typename === 'User')
        // No sortIndex available from CommunityMembers.
        .map((user) => ({ data: user }));
    } else {
      newData = collectTimeline(json, 'TimelineUser');
    }

    // Add captured data to the database.
    db.extAddUsers(ext.name, newData);

    logger.info(`CommunityMembers: ${newData.length} items received`);
  } catch (err) {
    logger.debug('API response', req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('CommunityMembers: Failed to parse API response', err as Error);
  }
};
