import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import {
  TimelineAddEntriesInstruction,
  TimelineAddToModuleInstruction,
  TimelineInstructions,
  TimelineTweet,
  Tweet,
  WithSortIndex,
} from '@/types';
import {
  extractTimelineTweet,
  isTimelineEntryProfileGrid,
  isTimelineEntryTweet,
} from '@/utils/api';
import { extractUserTimelineInstructions } from '@/utils/relay';
import logger from '@/utils/logger';

interface UserMediaResponse {
  data: {
    user: {
      result: {
        timeline: {
          timeline: {
            instructions: TimelineInstructions;
            metadata: unknown;
          };
        };
        __typename: 'User';
      };
    };
  };
}

// https://twitter.com/i/api/graphql/XIHPPDFf0sv_vq-jGY2R6A/UserPhotoTimeline
// https://twitter.com/i/api/graphql/nQtJBz_PX3Dr8Erk3oyhuA/UserVideoTimeline
// https://twitter.com/i/api/graphql/oMVVrI5kt3kOpyHHTTKf5Q/UserMedia # Retired 2026/08
export const UserMediaInterceptor: Interceptor = (req, res, ext) => {
  if (!/\/graphql\/.+\/(UserMedia|User(?:Photo|Video)Timeline)/.test(req.url)) {
    return;
  }

  try {
    const json: UserMediaResponse = JSON.parse(res.responseText);
    const instructions = extractUserTimelineInstructions(json, [
      'profile_user_video_timeline',
      'profile_user_photo_timeline',
      'profile_user_media_timeline',
    ]);

    const newData: WithSortIndex<Tweet>[] = [];

    // There are two types of instructions: "TimelineAddEntries" and "TimelineAddToModule".
    // For "Media", the "TimelineAddEntries" instruction initializes "profile-grid" module.
    // Update 2026/08: The "Videos" tab now returns plain tweet entries
    // while the "Photos" tab renamed modules to "profile-photo-grid".
    const timelineAddEntriesInstruction = instructions.find(
      (i) => i.type === 'TimelineAddEntries',
    ) as TimelineAddEntriesInstruction<TimelineTweet>;

    // The "TimelineAddEntries" instruction may not exist in some cases.
    const timelineAddEntriesInstructionEntries = timelineAddEntriesInstruction?.entries ?? [];

    for (const entry of timelineAddEntriesInstructionEntries) {
      // Extract normal tweets.
      if (isTimelineEntryTweet(entry)) {
        const tweet = extractTimelineTweet(entry.content.itemContent);
        if (tweet) {
          newData.push({ data: tweet, sortIndex: entry.sortIndex });
        }
      }

      if (isTimelineEntryProfileGrid(entry)) {
        const tweetsInSearchGrid = entry.content.items
          .map((i) => extractTimelineTweet(i.item.itemContent))
          .filter((t): t is Tweet => !!t)
          .map((t) => ({ data: t, sortIndex: entry.sortIndex }));

        newData.push(...tweetsInSearchGrid);
      }
    }

    // The "TimelineAddToModule" instruction then prepends items to existing "profile-grid" module.
    const timelineAddToModuleInstruction = instructions.find(
      (i) => i.type === 'TimelineAddToModule',
    ) as TimelineAddToModuleInstruction<TimelineTweet>;

    if (timelineAddToModuleInstruction) {
      const tweetsInProfileGrid = timelineAddToModuleInstruction.moduleItems
        .map((i) => extractTimelineTweet(i.item.itemContent))
        .filter((t): t is Tweet => !!t)
        // No sortIndex available from TimelineAddToModule.
        .map((t) => ({ data: t, sortIndex: undefined }));

      newData.push(...tweetsInProfileGrid);
    }

    // Add captured tweets to the database.
    db.extAddTweets(ext.name, newData);

    logger.info(`UserMedia: ${newData.length} items received`);
  } catch (err) {
    logger.debug(req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('UserMedia: Failed to parse API response', err as Error);
  }
};
