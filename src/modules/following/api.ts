import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import { TimelineInstructions, User } from '@/types';
import { extractDataFromResponse, extractTimelineUser } from '@/utils/api';
import { extractUserTimelineInstructions } from '@/utils/relay';
import logger from '@/utils/logger';

interface FollowingResponse {
  data: {
    user: {
      result: {
        timeline: {
          timeline: {
            instructions: TimelineInstructions;
          };
        };
        __typename: 'User';
      };
    };
  };
}

// https://twitter.com/i/api/graphql/iSicc7LrzWGBgDPL0tM_TQ/Following
export const FollowingInterceptor: Interceptor = (req, res, ext) => {
  if (!/\/graphql\/.+\/Following/.test(req.url)) {
    return;
  }

  try {
    const newData = extractDataFromResponse<FollowingResponse, User>(
      res,
      (json) => extractUserTimelineInstructions(json, ['following_timeline']),
      (entry) => extractTimelineUser(entry.content.itemContent),
    );

    // Add captured data to the database.
    db.extAddUsers(ext.name, newData);

    logger.info(`Following: ${newData.length} items received`);
  } catch (err) {
    logger.debug(req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('Following: Failed to parse API response', err as Error);
  }
};
