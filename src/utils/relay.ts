import { EntityURL, Media, TimelineInstructions, TweetUnion, User } from '@/types';

export const X_API_URL_PATTERN = /\/graphql\/|\/i\/api\/|\/1\.1\/|\/2\/|\/dm\//;

const SSR_URL_MAP: [string, string][] = [
  ['"favorites_by_time_timeline_v2"', 'likesQuery'],
  ['"bookmark_timeline_v2"', 'BookmarkTimeline'],
  ['"home_timeline_urt"', 'HomeTimeline'],
  ['"followers_timeline"', 'Followers'],
  ['"blue_verified_followers_timeline"', 'BlueVerifiedFollowers'],
  ['"following_timeline"', 'Following'],
  ['"profile_user_originals_timeline"', 'UserOriginalsTimeline'],
  ['"profile_user_replies_timeline"', 'UserRepliesTimeline'],
  ['"profile_user_reposts_timeline"', 'UserRepostsTimeline'],
  ['"profile_highlights_timeline"', 'UserHighlightsTweets'],
  ['"profile_user_video_timeline"', 'UserVideoTimeline'],
  ['"profile_user_photo_timeline"', 'UserPhotoTimeline'],
  ['"profile_user_media_timeline"', 'UserPhotoTimeline'],
  ['"threaded_conversation_with_injections_v2"', 'TweetDetail'],
  ['"retweeters_timeline"', 'tweetRetweetersQuery'],
  ['"search_by_raw_query"', 'SearchByRawQuery'],
  ['"tweet_result_by_rest_id"', 'TweetDetail'],
];

/**
 * Convert a millisecond timestamp into Twitter's legacy UTC date string
 * (e.g. "Thu Sep 28 11:07:25 +0000 2023").
 */
export function formatMsToTwitterDate(ms: number | string | undefined): string | undefined {
  const num = Number(ms);
  if (!ms || !Number.isFinite(num) || num <= 0) {
    return undefined;
  }
  const d = new Date(num);
  if (Number.isNaN(d.getTime())) {
    return undefined;
  }
  const [day, date, month, year, time] = d.toUTCString().replace(',', '').split(' ');
  return `${day} ${month} ${date} ${time} +0000 ${year}`;
}

/**
 * Normalize a User object from the new Relay GraphQL schema.
 */
export function normalizeUser<T extends Partial<User>>(user: T): T {
  if (!user || typeof user !== 'object') {
    return user;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = user as Record<string, any>;

  if (raw.is_blue_verified === undefined && raw.verification?.is_blue_verified !== undefined) {
    raw.is_blue_verified = Boolean(raw.verification.is_blue_verified);
  }
  if (raw.core && !raw.core.created_at && raw.core.created_at_ms !== undefined) {
    raw.core.created_at = formatMsToTwitterDate(raw.core.created_at_ms);
  }
  if (raw.dm_permissions === undefined && raw.legacy?.can_dm !== undefined) {
    raw.dm_permissions = { can_dm: Boolean(raw.legacy.can_dm) };
  }
  if (
    raw.relationship_perspectives === undefined &&
    (raw.is_following !== undefined || raw.is_followed_by !== undefined)
  ) {
    raw.relationship_perspectives = {
      ...(raw.is_following !== undefined ? { following: Boolean(raw.is_following) } : {}),
      ...(raw.is_followed_by !== undefined ? { followed_by: Boolean(raw.is_followed_by) } : {}),
    };
  }
  return user;
}

/**
 * Normalize Relay `media_entities2` entries to the legacy `Media` shape.
 */
export function normalizeRelayMedia(mediaList: unknown[], fullText?: string): Media[] {
  const chars = typeof fullText === 'string' ? [...fullText] : null;
  return (
    mediaList
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((item): item is Record<string, any> =>
        Boolean(item && (item as Media).media_url_https),
      )
      .map((item) => {
        const m = { ...item };
        m.media_key ??= m.id_str ? String(m.id_str) : undefined;
        if (!m.url) {
          const sliced =
            chars && Array.isArray(m.indices) && m.indices.length === 2
              ? chars.slice(Number(m.indices[0]), Number(m.indices[1])).join('')
              : '';
          m.url = sliced || m.expanded_url || m.media_url_https || '';
        }
        if (!m.display_url && typeof m.expanded_url === 'string') {
          m.display_url = m.expanded_url.replace(/^https?:\/\//, '');
        }
        return m as Media;
      })
  );
}

/**
 * Normalize a Tweet (or TweetUnion wrapper) from the new Relay GraphQL schema.
 */
export function normalizeTweet(tweet: TweetUnion): TweetUnion {
  if (!tweet || typeof tweet !== 'object') {
    return tweet;
  }
  if (tweet.__typename === 'TweetWithVisibilityResults' && tweet.tweet) {
    normalizeTweet(tweet.tweet);
    return tweet;
  }
  if (tweet.__typename !== 'Tweet') {
    return tweet;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = tweet as Record<string, any>;
  if (
    !raw.legacy &&
    (raw.details ||
      raw.counts ||
      raw.media_entities2 ||
      raw.perspective ||
      raw.quoted_tweet_results ||
      raw.retweeted_tweet_results)
  ) {
    raw.legacy = {};
  }

  const leg = raw.legacy;
  if (leg && typeof leg === 'object') {
    leg.id_str ??= raw.rest_id ? String(raw.rest_id) : undefined;
    leg.full_text ??= raw.details?.full_text;
    leg.created_at ??= formatMsToTwitterDate(raw.details?.created_at_ms);
    if (!leg.display_text_range && Array.isArray(raw.details?.display_text_range)) {
      leg.display_text_range = raw.details.display_text_range;
    }

    for (const k of [
      'favorite_count',
      'retweet_count',
      'bookmark_count',
      'quote_count',
      'reply_count',
    ]) {
      leg[k] ??= raw.counts?.[k];
    }
    for (const k of ['favorited', 'retweeted', 'bookmarked']) {
      leg[k] ??= raw.perspective?.[k];
    }
    leg.bookmarked ??= raw.bookmarked;

    leg.in_reply_to_status_id_str ??=
      raw.reply?.in_reply_to_status_id_str ??
      (raw.reply_to_results?.rest_id ? String(raw.reply_to_results.rest_id) : undefined);
    const replyUid =
      raw.reply?.in_reply_to_user_id_str ??
      raw.reply_to_user_results?.result?.rest_id ??
      raw.reply_to_user_results?.rest_id;
    leg.in_reply_to_user_id_str ??= replyUid ? String(replyUid) : undefined;
    leg.in_reply_to_screen_name ??=
      raw.reply?.in_reply_to_screen_name ?? raw.reply_to_user_results?.result?.core?.screen_name;

    leg.entities ??= {};
    if (Array.isArray(raw.url_entities) && raw.url_entities.length > 0) {
      leg.entities.urls = raw.url_entities as EntityURL[];
    } else if (!Array.isArray(leg.entities.urls)) {
      leg.entities.urls = [];
    }
    leg.entities.hashtags ??= Array.isArray(raw.details?.hashtag_entities)
      ? raw.details.hashtag_entities
      : [];
    leg.entities.symbols ??= Array.isArray(raw.details?.cashtag_entities)
      ? raw.details.cashtag_entities
      : [];
    leg.entities.user_mentions ??= Array.isArray(raw.mention_entities) ? raw.mention_entities : [];

    if (Array.isArray(raw.media_entities2) && raw.media_entities2.length > 0) {
      const media = normalizeRelayMedia(raw.media_entities2, leg.full_text);
      if (media.length > 0) {
        if (!leg.extended_entities?.media?.length) {
          leg.extended_entities = { media };
        }
        leg.entities.media = media;
      }
    } else {
      leg.entities.media ??= [];
    }

    if (raw.quoted_tweet_results?.result && !raw.quoted_status_result) {
      raw.quoted_status_result = {
        ...raw.quoted_tweet_results,
        result: normalizeTweet(raw.quoted_tweet_results.result as TweetUnion),
      };
    }
    if (raw.retweeted_tweet_results?.result && !leg.retweeted_status_result) {
      leg.retweeted_status_result = {
        ...raw.retweeted_tweet_results,
        result: normalizeTweet(raw.retweeted_tweet_results.result as TweetUnion),
      };
    }
  }

  if (raw.core?.user_results?.result) {
    normalizeUser(raw.core.user_results.result);
  }
  return tweet;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeModuleItem(item: any) {
  if (item && typeof item === 'object') {
    item.entryId ??= item.entry_id;
    if (item.item) {
      item.item.itemContent ??= item.item.content;
      item.item.clientEventInfo ??= item.item.client_event_info;
    }
  }
  return item;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeTimelineEntry(entry: any) {
  if (entry && typeof entry === 'object') {
    entry.entryId ??= entry.entry_id;
    entry.sortIndex ??= entry.sort_index;
    const content = entry.content;
    if (content && typeof content === 'object') {
      content.entryType ??= content.__typename;
      content.itemContent ??= content.content;
      content.displayType ??= content.display_type;
      if (Array.isArray(content.items)) {
        content.items = content.items.map(normalizeModuleItem);
      }
    }
  }
  return entry;
}

/**
 * Normalize timeline instructions from either legacy camelCase or Relay snake_case responses.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeTimelineInstructions(instructions: any): TimelineInstructions {
  if (!Array.isArray(instructions)) {
    return [];
  }
  return instructions.map((instr) => {
    if (!instr || typeof instr !== 'object') {
      return instr;
    }
    instr.type ??= instr.__typename;
    if (instr.type === 'TimelineAddEntries' && Array.isArray(instr.entries)) {
      instr.entries = instr.entries.map(normalizeTimelineEntry);
    } else if (instr.type === 'TimelinePinEntry' && instr.entry) {
      instr.entry = normalizeTimelineEntry(instr.entry);
    } else if (instr.type === 'TimelineAddToModule') {
      instr.moduleEntryId ??= instr.module_entry_id;
      instr.moduleItems ??= instr.module_items;
      if (Array.isArray(instr.moduleItems)) {
        instr.moduleItems = instr.moduleItems.map(normalizeModuleItem);
      }
    }
    return instr;
  }) as TimelineInstructions;
}

/**
 * Extract normalized timeline instructions from a User-rooted GraphQL response.
 */

export function extractUserTimelineInstructions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any,
  relayKeys: string[],
): TimelineInstructions {
  const data = json?.data;
  for (const user of [
    data?.user?.result,
    data?.user_result_by_screen_name?.result,
    data?.user_result_by_rest_id?.result,
  ]) {
    if (!user || typeof user !== 'object') {
      continue;
    }
    for (const key of relayKeys) {
      const instr = user[key]?.timeline?.instructions ?? user[key]?.instructions;
      if (Array.isArray(instr)) {
        return normalizeTimelineInstructions(instr);
      }
    }
    const legacy =
      user.timeline?.timeline?.instructions ?? user.timeline_v2?.timeline?.instructions;
    if (Array.isArray(legacy)) {
      return normalizeTimelineInstructions(legacy);
    }
  }
  return [];
}

/**
 * Map a TanStack Router SSR `Result.Ok` JSON string to a virtual GraphQL URL.
 */
export function inferSsrVirtualUrl(jsonStr: string): string | null {
  if (!jsonStr || jsonStr[0] !== '{') {
    return null;
  }
  for (const [marker, opName] of SSR_URL_MAP) {
    if (jsonStr.includes(marker)) {
      return `https://api.x.com/graphql/ssr/${opName}`;
    }
  }
  if (jsonStr.includes('"user_result_by_screen_name"')) {
    if (jsonStr.includes('"about_profile"')) {
      return 'https://api.x.com/graphql/ssr/AboutAccountQuery';
    }
    if (jsonStr.includes('"relationship_counts"') && jsonStr.includes('"profile_bio"')) {
      return 'https://api.x.com/graphql/ssr/UserByScreenName';
    }
  }
  return null;
}
