import { Interceptor } from '@/core/extensions';
import { db } from '@/core/database';
import {
  TimelineAddEntriesInstruction,
  TimelineAddToModuleInstruction,
  TimelineInstructions,
  TimelineTweet,
  Tweet,
  TweetUnion,
  WithSortIndex,
} from '@/types';
import {
  extractTimelineTweet,
  extractTweetUnion,
  isTimelineEntryConversationThread,
  isTimelineEntryTweet,
} from '@/utils/api';
import { normalizeTimelineInstructions } from '@/utils/relay';
import logger from '@/utils/logger';

interface TweetDetailResponse {
  data: {
    threaded_conversation_with_injections_v2?: {
      instructions: TimelineInstructions;
    };
    tweet_result_by_rest_id?: {
      result?: TweetUnion;
    };
  };
}

interface ModeratedTimelineResponse {
  data: {
    tweet: {
      result: {
        timeline_response: {
          timeline: {
            instructions: TimelineInstructions;
          };
        };
      };
    };
  };
}

// https://twitter.com/i/api/graphql/8sK2MBRZY9z-fgmdNpR3LA/TweetDetail
// https://twitter.com/i/api/graphql/a8M2LqEB5TwbW_eDrsmcDA/ModeratedTimeline
export const TweetDetailInterceptor: Interceptor = (req, res, ext) => {
  const isTweetDetail = /\/graphql\/.+\/TweetDetail/.test(req.url);
  const isModeratedTimeline = /\/graphql\/.+\/ModeratedTimeline/.test(req.url);

  if (!isTweetDetail && !isModeratedTimeline) {
    return;
  }

  try {
    const json: TweetDetailResponse | ModeratedTimelineResponse = JSON.parse(res.responseText);
    let instructions: TimelineInstructions = [];
    const newData: WithSortIndex<Tweet>[] = [];

    // Determine the endpoint and extract instructions accordingly.
    if (isTweetDetail) {
      const td = json as TweetDetailResponse;
      instructions = normalizeTimelineInstructions(
        td.data?.threaded_conversation_with_injections_v2?.instructions,
      );

      // New X-Web SSR returns the focal tweet under `data.tweet_result_by_rest_id.result`.
      const focalTweet = td.data?.tweet_result_by_rest_id?.result
        ? extractTweetUnion(td.data.tweet_result_by_rest_id.result)
        : null;
      if (focalTweet) {
        newData.push({ data: focalTweet, sortIndex: undefined });
      }
    } else if (isModeratedTimeline) {
      instructions = normalizeTimelineInstructions(
        (json as ModeratedTimelineResponse).data?.tweet?.result?.timeline_response?.timeline
          ?.instructions,
      );
    }

    const timelineAddEntriesInstruction = instructions.find(
      (i) => i.type === 'TimelineAddEntries',
    ) as TimelineAddEntriesInstruction<TimelineTweet>;

    // When loading more tweets in conversation, the "TimelineAddEntries" instruction may not exist.
    const timelineAddEntriesInstructionEntries = timelineAddEntriesInstruction?.entries ?? [];

    for (const entry of timelineAddEntriesInstructionEntries) {
      // The main tweet.
      if (isTimelineEntryTweet(entry)) {
        const tweet = extractTimelineTweet(entry.content.itemContent);
        if (tweet) {
          newData.push({ data: tweet, sortIndex: entry.sortIndex });
        }
      }

      // The conversation thread (only for TweetDetail).
      if (isTweetDetail && isTimelineEntryConversationThread(entry)) {
        // Be careful about the "conversationthread-{id}-cursor-showmore-{cid}" item.
        const tweetsInConversation = entry.content.items
          .map((i) => {
            if (i.entryId.includes('-tweet-')) {
              return extractTimelineTweet(i.item.itemContent);
            }
          })
          .filter((t): t is Tweet => !!t)
          .map((t) => ({ data: t, sortIndex: entry.sortIndex }));

        newData.push(...tweetsInConversation);
      }
    }

    // Lazy-loaded conversations.
    const timelineAddToModuleInstruction = instructions.find(
      (i) => i.type === 'TimelineAddToModule',
    ) as TimelineAddToModuleInstruction<TimelineTweet>;

    if (timelineAddToModuleInstruction) {
      const tweetsInConversation = timelineAddToModuleInstruction.moduleItems
        .map((i) => extractTimelineTweet(i.item.itemContent))
        .filter((t): t is Tweet => !!t)
        // No sortIndex available from TimelineAddToModule.
        .map((t) => ({ data: t, sortIndex: undefined }));

      newData.push(...tweetsInConversation);
    }

    // Add captured tweets to the database.
    db.extAddTweets(ext.name, newData);

    logger.info(`TweetDetail: ${newData.length} items received`);
  } catch (err) {
    logger.debug(req.method, req.url, res.status, res.responseText);
    logger.errorWithBanner('TweetDetail: Failed to parse API response', err as Error);
  }
};
