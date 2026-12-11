import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import {
  TimelineAddEntriesInstruction,
  TimelineInstructions,
  TimelinePinEntryInstruction,
  TimelineTweet,
  Tweet,
  WithSortIndex,
} from '@/types';
import {
  extractTimelineTweet,
  isTimelineEntryProfileConversation,
  isTimelineEntryTweet,
} from '@/utils/api';
import { extractUserTimelineInstructions } from '@/utils/relay';
import logger from '@/utils/logger';

interface UserTweetsResponse {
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

// https://twitter.com/i/api/graphql/jcbfqPu_2XMNOwVyGypRhw/UserOriginalsTimeline
// https://twitter.com/i/api/graphql/dRUXRSlEIPlVmPgOQ8Z43g/UserRepliesTimeline
// https://twitter.com/i/api/graphql/bV_DHAIvQ945LAA1-eIIow/UserRepostsTimeline
// https://twitter.com/i/api/graphql/ryXhzHPlD6YJE137gSf7mQ/UserHighlightsTweets
// https://twitter.com/i/api/graphql/H8OOoI-5ZE4NxgRr8lfyWg/UserTweets # Retired 2026/08
// https://twitter.com/i/api/graphql/Q6aAvPw7azXZbqXzuqTALA/UserTweetsAndReplies # Retired 2026/08
export const UserTweetsInterceptor: Interceptor = (req, res, ext) => {
  if (
    !/\/graphql\/.+\/(UserTweets|User(?:Originals|Replies|Reposts)Timeline|UserHighlightsTweets)/.test(
      req.url,
    )
  ) {
    return;
  }

  try {
    const json: UserTweetsResponse = JSON.parse(res.responseText);
    const instructions = extractUserTimelineInstructions(json, [
      'profile_user_originals_timeline',
      'profile_user_replies_timeline',
      'profile_user_reposts_timeline',
      'profile_highlights_timeline',
    ]);

    const newData: WithSortIndex<Tweet>[] = [];

    // The pinned tweet.
    const timelinePinEntryInstruction = instructions.find(
      (i) => i.type === 'TimelinePinEntry',
    ) as TimelinePinEntryInstruction;

    if (timelinePinEntryInstruction) {
      const tweet = extractTimelineTweet(timelinePinEntryInstruction.entry.content.itemContent);
      if (tweet) {
        newData.push({ data: tweet, sortIndex: timelinePinEntryInstruction.entry.sortIndex });
      }
    }

    // Normal tweets.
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

      // Extract conversations.
      if (isTimelineEntryProfileConversation(entry)) {
        const tweetsInConversation = entry.content.items
          .map((i) => extractTimelineTweet(i.item.itemContent))
          .filter((t): t is Tweet => !!t)
          // All tweets in the same conversation share the parent entry's sortIndex,
          // since they don't have their own sortIndex.
          .map((t) => ({ data: t, sortIndex: entry.sortIndex }));

        newData.push(...tweetsInConversation);
      }
    }

    // Add captured tweets to the database.
    db.extAddTweets(ext.name, newData);

    logger.info(`UserTweets: ${newData.length} items received`);
  } catch (err) {
    logger.debug(req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('UserTweets: Failed to parse API response', err as Error);
  }
};
