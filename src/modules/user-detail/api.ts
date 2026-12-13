import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import { User } from '@/types';
import { getGraphQLOperationName } from '@/utils/api';
import logger from '@/utils/logger';

interface UserDetailResponse {
  data: {
    user: {
      result: User;
    };
    user_result_by_screen_name: {
      result: User;
    };
  };
}

// https://twitter.com/i/api/graphql/BQ6xjFU6Mgm-WhEP3OiT9w/UserByScreenName
// https://api.x.com/graphql/3RyYnwu-d2G4Ohnswl82Vw/UserByScreenName
export const UserDetailInterceptor: Interceptor = (req, res, ext) => {
  if (getGraphQLOperationName(req.url) !== 'UserByScreenName') {
    return;
  }

  try {
    const json: UserDetailResponse = JSON.parse(res.responseText);
    const user = (json.data.user ?? json.data.user_result_by_screen_name).result;

    // The new web app occasionally returns a stub. Don't let it overwrite the stored profile.
    if (!user.core?.name) {
      return;
    }

    const newData = [{ data: user }];

    // Add captured data to the database.
    db.extAddUsers(ext.name, newData);

    logger.info(`UserDetail: ${newData.length} items received`);
  } catch (err) {
    logger.debug('API response', req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('UserDetail: Failed to parse API response', err as Error);
  }
};
