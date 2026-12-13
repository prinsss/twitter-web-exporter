import {
  EntityURL,
  Media,
  Tag,
  TimelineTweet,
  TimelineUser,
  Tweet,
  TweetUnion,
  User,
  WithSortIndex,
} from '@/types';
import dayjs from 'dayjs';
import { parseTwitterDateTime } from './common';
import logger from './logger';

/**
 * Compare two sortIndex strings for descending sort.
 * The bigger the sortIndex, the earlier the entry appears in the timeline.
 */
export function compareSortIndex(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0;
  const ai = BigInt(a);
  const bi = BigInt(b);
  return bi > ai ? 1 : bi < ai ? -1 : 0;
}

/**
 * Collect every tweet or user from the API response.
 *
 * Items are now found by their `__typename` instead of by their position. So hopefully,
 * even if the structure of timelines change (like it did in the new web app),
 * the data we need can still be collected with no extra adaptation.
 */
export function collectTimeline(json: unknown, type: 'TimelineTweet'): WithSortIndex<Tweet>[];
export function collectTimeline(json: unknown, type: 'TimelineUser'): WithSortIndex<User>[];
export function collectTimeline(json: unknown, type: 'TimelineTweet' | 'TimelineUser') {
  const items: WithSortIndex<Tweet | User>[] = [];
  const toSkip = new Set(['related_tweet', 'suggest_who_to_follow']);

  const visit = (node: unknown, sortIndex: string | undefined) => {
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, sortIndex));
      return;
    }

    if (!isObject(node)) {
      return;
    }

    // Skip recommendation modules that are injected into timelines, e.g. "Discover more"
    const info = node.clientEventInfo ?? node.client_event_info;
    if (isObject(info) && typeof info.component === 'string' && toSkip.has(info.component)) {
      return;
    }

    // Only entries have a sort index. Items in modules inherit the one of their entry.
    const index = node.sortIndex ?? node.sort_index;
    if (typeof index === 'string') {
      sortIndex = index;
    }

    if (isTimelineTweet(node) || isTimelineUser(node)) {
      if (node.__typename === type) {
        const data =
          node.__typename === 'TimelineTweet'
            ? extractTimelineTweet(node)
            : extractTimelineUser(node);
        if (data) {
          items.push({ data, sortIndex });
        }
      }
      // Don't collect nested items like quoted or retweeted tweets as dedicated items.
      return;
    }

    Object.values(node).forEach((child) => visit(child, sortIndex));
  };

  visit(json, undefined);
  return items;
}

/**
 * Get operation names from GraphQL requests of both the old and new web apps.
 *
 * @example
 * https://x.com/i/api/graphql/rRXFSG5vR6drKr5M37YOTw/Followers => Followers
 * https://api.x.com/graphql/cJy10eiXU_plLT8nQNeOJQ/followersQuery => followersQuery
 */
export function getGraphQLOperationName(url: string) {
  return url.match(/\/graphql\/[^/]+\/([^/?]+)/)?.[1] ?? '';
}

/**
 * Tweets with visibility limitation have an additional layer of nesting.
 * Extract the real tweet object from the wrapper.
 */
export function extractTimelineTweet(itemContent: TimelineTweet): Tweet | null {
  const tweetUnion = itemContent.tweet_results.result;

  if (!tweetUnion) {
    logger.warn(
      "TimelineTweet is empty. This could happen when the tweet's visibility is limited by Twitter.",
      itemContent,
    );
    return null;
  }

  return extractTweetUnion(tweetUnion);
}

/**
 * Extract the user object from the timeline entry, ignoring unavailable users.
 */
export function extractTimelineUser(itemContent: TimelineUser): User | null {
  const user = itemContent.user_results.result;

  if (!user || user.__typename !== 'User') {
    logger.warn(
      "TimelineUser is empty. This could happen when the user's account is suspended or deleted.",
      itemContent,
    );
    return null;
  }

  return user;
}

/*
|--------------------------------------------------------------------------
| Type predicates.
|
| Use these functions to narrow down the type of timeline entries.
|--------------------------------------------------------------------------
*/

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isTimelineTweet(node: unknown): node is TimelineTweet {
  return isObject(node) && node.__typename === 'TimelineTweet';
}

function isTimelineUser(node: unknown): node is TimelineUser {
  return isObject(node) && node.__typename === 'TimelineUser';
}

/*
|--------------------------------------------------------------------------
| Object extractors.
|
| Use these functions to extract data from the API response.
|--------------------------------------------------------------------------
*/

export function extractTweetUnion(tweet: TweetUnion): Tweet | null {
  try {
    if (tweet.__typename === 'Tweet') {
      return filterEmptyTweet(tweet);
    }

    if (tweet.__typename === 'TweetWithVisibilityResults') {
      return filterEmptyTweet(tweet.tweet);
    }

    if (tweet.__typename === 'TweetTombstone') {
      logger.warn(`TweetTombstone received (Reason: ${tweet.tombstone?.text?.text})`, tweet);
      return null;
    }

    if (tweet.__typename === 'TweetUnavailable') {
      logger.warn('TweetUnavailable received (Reason: unknown)', tweet);
      return null;
    }

    logger.debug('Tweet data', tweet);
    logger.errorWithBanner('Unknown tweet type received');
  } catch (err) {
    logger.debug('Tweet data', tweet);
    logger.errorWithBanner('Failed to extract tweet', err as Error);
  }

  return null;
}

export function extractRetweetedTweet(tweet: Tweet): Tweet | null {
  const result =
    tweet.legacy?.retweeted_status_results?.result ?? tweet.legacy?.retweeted_status_result?.result;
  if (result) {
    return extractTweetUnion(result);
  }

  return null;
}

export function extractQuotedTweet(tweet: Tweet): Tweet | null {
  const result = tweet.quoted_tweet_results?.result ?? tweet.quoted_status_result?.result;
  if (result) {
    return extractTweetUnion(result);
  }

  return null;
}

export function extractTweetUserScreenName(tweet: Tweet): string {
  return tweet.core?.user_results?.result?.core?.screen_name ?? '';
}

export function extractTweetMedia(tweet: Tweet): Media[] {
  // Always use the real tweet object for retweeted tweets
  // since Twitter may truncate the media list for retweets.
  const realTweet = extractRetweetedTweet(tweet) ?? tweet;

  if (realTweet.details) {
    return realTweet.media_entities2 ?? [];
  }

  // Prefer `extended_entities` over `entities` for media list.
  if (realTweet.legacy?.extended_entities?.media) {
    return realTweet.legacy.extended_entities.media;
  }

  return realTweet.legacy?.entities?.media ?? [];
}

export function extractTweetMediaTags(tweet: Tweet): Tag[] {
  const media = extractTweetMedia(tweet);
  const dedupedTags: Tag[] = [];

  for (const item of media) {
    const tags = getMediaTags(item);
    for (const tag of tags) {
      if (dedupedTags.some((t) => t.user_id === tag.user_id)) {
        continue;
      }
      dedupedTags.push(tag);
    }
  }

  return dedupedTags;
}

export function extractTweetFullText(tweet: Tweet): string {
  return tweet?.note_tweet?.note_tweet_results?.result?.text ?? extractTweetText(tweet);
}

export function extractTweetText(tweet: Tweet): string {
  return tweet?.details?.full_text ?? tweet?.legacy?.full_text ?? '';
}

export function extractTweetUrlEntities(tweet: Tweet): EntityURL[] {
  if (tweet.details) {
    return [
      ...(tweet.url_entities ?? []),
      ...getMediaUrlEntities(tweet.media_entities2 ?? [], tweet.details.full_text),
    ];
  }

  return [...(tweet.legacy?.entities?.urls ?? []), ...(tweet.legacy?.entities?.media ?? [])];
}

export function extractTweetCreatedAt(tweet: Tweet): dayjs.Dayjs {
  if (tweet.details) {
    // Media grid items have no `created_at_ms`. Extract from the snowflake ID as fallback.
    // See: https://www.epochconverter.com/snowflake
    const ts = tweet.details.created_at_ms ?? Number(BigInt(tweet.rest_id) >> 22n) + 1288834974657;
    return dayjs(ts);
  }

  return parseTwitterDateTime(tweet.legacy?.created_at);
}

export function extractTweetCount(
  tweet: Tweet,
  key: keyof NonNullable<Tweet['counts']>,
): number | undefined {
  return tweet.counts?.[key] ?? tweet.legacy?.[key];
}

export function extractTweetPerspective(
  tweet: Tweet,
  key: keyof NonNullable<Tweet['perspective']>,
): boolean | undefined {
  return tweet.perspective?.[key] ?? tweet.legacy?.[key];
}

export function extractTweetInReplyToStatusId(tweet: Tweet): string | undefined {
  return tweet.reply_to_results?.rest_id ?? tweet.legacy?.in_reply_to_status_id_str;
}

export function extractTweetInReplyToScreenName(tweet: Tweet): string | undefined {
  return (
    tweet.reply_to_user_results?.result?.core?.screen_name ?? tweet.legacy?.in_reply_to_screen_name
  );
}

/*
|--------------------------------------------------------------------------
| User field accessors.
|
| Since the `legacy` object was removed we need to support both the new and old formats.
|--------------------------------------------------------------------------
*/

export function extractUserCreatedAt(user: Partial<User>): dayjs.Dayjs {
  if (user.core?.created_at_ms != null) {
    return dayjs(user.core.created_at_ms);
  }

  return parseTwitterDateTime(user.core?.created_at);
}

export function extractUserBlueVerified(user: User): boolean | undefined {
  return user.verification?.is_blue_verified ?? user.is_blue_verified;
}

export function extractUserDescription(user: User): string | undefined {
  return user.profile_bio?.description ?? user.legacy?.description;
}

export function extractUserDescriptionEntities(user: User): EntityURL[] {
  return (
    user.profile_bio?.entities?.description?.urls ?? user.legacy?.entities?.description?.urls ?? []
  );
}

export function extractUserWebsite(user: User): string | undefined {
  return user.website?.url ?? user.legacy?.url;
}

export function extractUserWebsiteEntities(user: User): EntityURL[] {
  return user.profile_bio?.entities?.url?.urls ?? user.legacy?.entities?.url?.urls ?? [];
}

export function extractUserProfileBanner(user: User): string | undefined {
  return user.banner?.image_url ?? user.legacy?.profile_banner_url;
}

export function extractUserFollowersCount(user: User): number | undefined {
  return user.relationship_counts?.followers ?? user.legacy?.followers_count;
}

export function extractUserFollowingCount(user: User): number | undefined {
  return user.relationship_counts?.following ?? user.legacy?.friends_count;
}

export function extractUserStatusesCount(user: User): number | undefined {
  return user.tweet_counts?.tweets ?? user.legacy?.statuses_count;
}

export function extractUserMediaCount(user: User): number | undefined {
  return user.tweet_counts?.media_tweets ?? user.legacy?.media_count;
}

export function extractUserFavouritesCount(user: User): number | undefined {
  return user.action_counts?.favorites_count ?? user.legacy?.favourites_count;
}

export function extractUserListedCount(user: User): number | undefined {
  // No replacement currently exists for this field in the new format.
  return user.legacy?.listed_count;
}

export function filterEmptyTweet(tweet: Tweet): Tweet | null {
  if (!tweet.legacy) {
    logger.warn('Empty tweet received', tweet);
    return null;
  }

  return tweet;
}

/*
|--------------------------------------------------------------------------
| Media operations.
|
| Use these functions to manipulate media URLs.
|--------------------------------------------------------------------------
*/

export function getMediaIndex(tweet: Tweet, media: Media): number {
  return extractTweetMedia(tweet).findIndex((value) => value.id_str === media.id_str);
}

export function getMediaOriginalUrl(media: Media): string {
  // For videos, use the highest bitrate variant.
  if (media.type === 'video' || media.type === 'animated_gif') {
    const variants = media.video_info?.variants ?? [];
    let maxBitrateVariant = variants[0];

    for (const variant of variants) {
      if (variant.bitrate && variant.bitrate > (maxBitrateVariant?.bitrate ?? 0)) {
        maxBitrateVariant = variant;
      }
    }

    return maxBitrateVariant?.url ?? media.media_url_https;
  }

  // For photos, use the original size.
  return formatTwitterImage(media.media_url_https, 'orig');
}

function getMediaUrlEntities(media: Media[], text: string): EntityURL[] {
  const chars = Array.from(text);
  return media.flatMap((item) => {
    // Media in the new web app have no `url`, so we read their t.co links from the text.
    const url = item.indices && chars.slice(item.indices[0], item.indices[1]).join('');
    return url ? [{ ...item, url }] : [];
  });
}

export function getMediaTags(media: Media): Tag[] {
  return media.features?.all?.tags ?? [];
}

export function formatTwitterImage(
  imgUrl: string,
  name: 'thumb' | 'small' | 'medium' | 'large' | 'orig' = 'medium',
): string {
  const regex = /^(https?:\/\/pbs\.twimg\.com\/media\/.+)\.(\w+)$/;
  const match = imgUrl.match(regex);

  if (!match) {
    return `${imgUrl}?name=${name}`;
  }

  const [, url, ext] = match;
  return `${url}?format=${ext}&name=${name}`;
}

export function getProfileImageOriginalUrl(url: string): string {
  return url.replace(/_normal\.(jpe?g|png|gif)$/, '.$1');
}

export function getFileExtensionFromUrl(url: string): string {
  // https://pbs.twimg.com/media/F1aT_M9aAAEgJwi.jpg
  // https://pbs.twimg.com/media/F1aT_M9aAAEgJwi?format=jpg&name=orig
  // https://video.twimg.com/ext_tw_video/1724535034051166208/pu/vid/avc1/1508x1080/xU8GJO6bXmUurBIf.mp4?tag=14
  // https://pbs.twimg.com/card_img/1740118695274536960/Y1NUiWkZ?format=png&name=orig
  // https://pbs.twimg.com/profile_images/1652878800311427073/j0-3owJd_normal.jpg
  // https://pbs.twimg.com/profile_banners/4686835494/1698680296
  const regex = /format=(\w+)|\.(\w+)$|\.(\w+)\?.+$/;
  const match = regex.exec(url);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? 'jpg';
}

export function getTweetURL(tweet: Tweet): string {
  return `https://twitter.com/${extractTweetUserScreenName(tweet)}/status/${tweet.rest_id}`;
}

export function getUserURL(user: User | string | undefined): string {
  return `https://twitter.com/${typeof user === 'string' ? user : user?.core?.screen_name}`;
}

export function getInReplyToTweetURL(tweet: Tweet): string {
  return `https://twitter.com/${extractTweetInReplyToScreenName(tweet)}/status/${extractTweetInReplyToStatusId(tweet)}`;
}
