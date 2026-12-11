import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import { User } from '@/types';
import { normalizeUser } from '@/utils/relay';
import logger from '@/utils/logger';

interface UserDetailResponse {
  data: {
    user?: {
      result?: User;
    };
    user_result_by_screen_name?: {
      result?: User;
    };
    user_result_by_rest_id?: {
      result?: User;
    };
  };
}

// https://twitter.com/i/api/graphql/BQ6xjFU6Mgm-WhEP3OiT9w/UserByScreenName
export const UserDetailInterceptor: Interceptor = (req, res, ext) => {
  if (!/\/graphql\/.+\/UserByScreenName/.test(req.url)) {
    return;
  }

  try {
    const json: UserDetailResponse = JSON.parse(res.responseText);
    const result =
      json.data?.user?.result ??
      json.data?.user_result_by_screen_name?.result ??
      json.data?.user_result_by_rest_id?.result;

    if (!result || result.__typename !== 'User' || !result.rest_id) {
      return;
    }

    const newData = [{ data: normalizeUser(result) }];

    // Add captured data to the database.
    db.extAddUsers(ext.name, newData);

    logger.info(`UserDetail: ${newData.length} items received`);
  } catch (err) {
    logger.debug(req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('UserDetail: Failed to parse API response', err as Error);
  }
};
