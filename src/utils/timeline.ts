import { db } from '@/core/database';
import { ExtensionType, Interceptor } from '@/core/extensions';
import { collectTimeline, getGraphQLOperationName } from './api';
import logger from './logger';

/**
 * A factory to create common timeline interceptors, which capture users/tweets from the timeline
 * of given GraphQL operations, depending on the extension type.
 *
 * @param operations The GraphQL operation names to intercept.
 * @returns An interceptor function. Captured data will be saved to the DB.
 */
export function timelineInterceptor(operations: string[]): Interceptor {
  const names = new Set(operations);

  return (req, res, ext) => {
    if (!names.has(getGraphQLOperationName(req.url))) {
      return;
    }

    const label = ext.name.replace('Module', '');

    try {
      const json = JSON.parse(res.responseText);

      if (ext.type === ExtensionType.USER) {
        const newData = collectTimeline(json, 'TimelineUser');
        db.extAddUsers(ext.name, newData);
        logger.info(`${label}: ${newData.length} items received`);
      } else {
        const newData = collectTimeline(json, 'TimelineTweet');
        db.extAddTweets(ext.name, newData);
        logger.info(`${label}: ${newData.length} items received`);
      }
    } catch (err) {
      logger.debug('API response', req.method, req.url, res.status, res.responseText);
      logger.errorWithBanner(`${label}: Failed to parse API response`, err as Error);
    }
  };
}
