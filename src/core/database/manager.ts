import { unsafeWindow } from '$';
import Dexie, { KeyPaths } from 'dexie';
import { exportDB, importInto } from 'dexie-export-import';

import packageJson from '@/../package.json';
import { Capture, Tweet, User, UserLegacy, WithSortIndex } from '@/types';
import { compareSortIndex, extractTweetMedia } from '@/utils/api';
import { parseTwitterDateTime } from '@/utils/common';
import { migration_20250609 } from '@/utils/migration';
import logger from '@/utils/logger';
import { ExtensionType } from '../extensions';
import { options } from '../options';

const DB_NAME = packageJson.name;
const DB_VERSION = 3;

declare global {
  interface Window {
    __META_DATA__?: {
      userId: string;
      userHash: string;
    };
    __INITIAL_DATA__?: {
      viewerId?: string;
      viewerScreenName?: string;
    };
    $R?: Record<string, unknown>;
  }
}

// Some modules (e.g. UserAboutModule) write special field to users table, which is not included
// in the default User type and thus not handled by other modules like UserDetailModule.
// We need to preserve this field when doing upserts to avoid losing data.
const PRESERVED_USER_FIELDS: (keyof User)[] = ['about_profile'];

export class DatabaseManager {
  private db!: Dexie;
  private ready: Promise<void>;
  private resolveReady?: () => void;

  constructor() {
    if (
      !options.get('dedicatedDbForAccounts') ||
      this.resolveUserId() ||
      typeof document === 'undefined' ||
      document.readyState !== 'loading'
    ) {
      this.connectDb();
      this.ready = Promise.resolve();
      return;
    }

    // At `document-start`, `__META_DATA__` / `__INITIAL_DATA__` may not be injected yet.
    this.ready = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });
    document.addEventListener('DOMContentLoaded', () => this.connectDb(), { once: true });
  }

  private resolveUserId() {
    const globalObject = unsafeWindow ?? window ?? globalThis;
    return globalObject.__META_DATA__?.userId ?? globalObject.__INITIAL_DATA__?.viewerId ?? null;
  }

  private connectDb() {
    if (this.db) {
      return;
    }
    const userId = this.resolveUserId() ?? 'unknown';
    const suffix = options.get('dedicatedDbForAccounts') ? `_${userId}` : '';
    logger.debug(`Using database: ${DB_NAME}${suffix} for userId: ${userId}`);
    this.db = new Dexie(`${DB_NAME}${suffix}`);
    this.init();
    this.resolveReady?.();
    this.resolveReady = undefined;
  }

  private async ensureReady() {
    if (!this.db && this.resolveUserId()) {
      this.connectDb();
    }
    await this.ready;
  }

  /*
  |--------------------------------------------------------------------------
  | Type-Safe Table Accessors
  |--------------------------------------------------------------------------
  */

  private tweets() {
    return this.db.table<Tweet>('tweets');
  }

  private users() {
    return this.db.table<User>('users');
  }

  private captures() {
    return this.db.table<Capture>('captures');
  }

  /*
  |--------------------------------------------------------------------------
  | Read Methods for Extensions
  |--------------------------------------------------------------------------
  */

  async extGetCaptures(extName: string) {
    await this.ensureReady();
    return this.captures().where('extension').equals(extName).toArray().catch(this.logError);
  }

  async extGetCaptureCount(extName: string) {
    await this.ensureReady();
    return this.captures().where('extension').equals(extName).count().catch(this.logError);
  }

  async extGetCapturedTweets(extName: string) {
    const captures = await this.extGetCaptures(extName);
    if (!captures) {
      return [];
    }

    const tweetIds = this.sortCaptures(captures).map((capture) => capture.data_key);
    const tweets = await this.tweets()
      .where('rest_id')
      .anyOf(tweetIds)
      .filter((t) => this.filterEmptyTweet(t))
      .toArray()
      .catch(this.logError);
    if (!tweets) {
      return [];
    }

    // Sort again based on capture order since IndexDB query with "anyOf" does not obey that order.
    const map = new Map(tweets.map((t) => [t.rest_id, t]));
    return tweetIds.map((id) => map.get(id)).filter((t): t is Tweet => !!t);
  }

  async extGetCapturedUsers(extName: string) {
    const captures = await this.extGetCaptures(extName);
    if (!captures) {
      return [];
    }

    const userIds = this.sortCaptures(captures).map((capture) => capture.data_key);
    const users = await this.users()
      .where('rest_id')
      .anyOf(userIds)
      .filter((u) => this.filterEmptyUser(u))
      .toArray()
      .catch(this.logError);
    if (!users) {
      return [];
    }

    // Sort again based on capture order since IndexDB query with "anyOf" does not obey that order.
    const map = new Map(users.map((u) => [u.rest_id, u]));
    return userIds.map((id) => map.get(id)).filter((u): u is User => !!u);
  }

  /*
  |--------------------------------------------------------------------------
  | Write Methods for Extensions
  |--------------------------------------------------------------------------
  */

  async extAddTweets(extName: string, items: WithSortIndex<Tweet>[]) {
    const sorted = this.sortItems(items);
    await this.upsertTweets(sorted.map((item) => item.data));
    await this.upsertCaptures(
      sorted.map((item, i) => ({
        id: `${extName}-${item.data.rest_id}`,
        extension: extName,
        type: ExtensionType.TWEET,
        data_key: item.data.rest_id,
        // Here we add a small increment to make sure that the original order is preserved
        // when falling back to created_at sorting in case of missing sortIndex.
        created_at: Date.now() + i,
        sort_index: item.sortIndex,
      })),
    );
  }

  async extAddUsers(extName: string, items: WithSortIndex<User>[]) {
    const sorted = this.sortItems(items);
    await this.upsertUsers(sorted.map((item) => item.data));
    await this.upsertCaptures(
      sorted.map((item, i) => ({
        id: `${extName}-${item.data.rest_id}`,
        extension: extName,
        type: ExtensionType.USER,
        data_key: item.data.rest_id,
        created_at: Date.now() + i,
        sort_index: item.sortIndex,
      })),
    );
  }

  async extUpdateUsers(
    extName: string,
    items: WithSortIndex<Partial<User> & { rest_id: string }>[],
  ) {
    const sorted = this.sortItems(items);

    // Since Dexie's bulkPut will overwrite the entire record if the primary key matches,
    // we use merge mode to perform a real "upsert" that merges existing data with new data.
    await this.upsertUsers(
      sorted.map((item) => item.data),
      true,
    );
    await this.upsertCaptures(
      sorted.map((item, i) => ({
        id: `${extName}-${item.data.rest_id}`,
        extension: extName,
        type: ExtensionType.USER,
        data_key: item.data.rest_id,
        created_at: Date.now() + i,
        sort_index: item.sortIndex,
      })),
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Delete Methods for Extensions
  |--------------------------------------------------------------------------
  */

  async extClearCaptures(extName: string) {
    const captures = await this.extGetCaptures(extName);
    if (!captures) {
      return;
    }
    return this.captures().bulkDelete(captures.map((capture) => capture.id));
  }

  /*
  |--------------------------------------------------------------------------
  | Export and Import Methods
  |--------------------------------------------------------------------------
  */

  async export() {
    await this.ensureReady();
    logger.info('Exporting database...');
    return exportDB(this.db).catch(this.logError);
  }

  async import(data: Blob) {
    await this.ensureReady();
    logger.info('Importing database...');

    try {
      await importInto(this.db, data, {
        acceptVersionDiff: true,
        overwriteValues: true,
      });

      // Run migrations for legacy user format in case the imported data contains old user records.
      await this.db.transaction('rw', this.tweets(), this.users(), (tx) => migration_20250609(tx));
    } catch (error) {
      this.logError(error);
      throw error;
    }
  }

  async clear() {
    await this.deleteAllCaptures();
    await this.deleteAllTweets();
    await this.deleteAllUsers();
    logger.info('Database cleared');
  }

  async count() {
    try {
      await this.ensureReady();
      return {
        tweets: await this.tweets().count(),
        users: await this.users().count(),
        captures: await this.captures().count(),
      };
    } catch (error) {
      this.logError(error);
      return null;
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Common Methods
  |--------------------------------------------------------------------------
  */

  async upsertTweets(tweets: Tweet[]) {
    await this.ensureReady();
    return this.db
      .transaction('rw', this.tweets(), () => {
        const data: Tweet[] = tweets.map((tweet) => ({
          ...tweet,
          twe_private_fields: {
            created_at: +parseTwitterDateTime(tweet.legacy?.created_at),
            updated_at: Date.now(),
            media_count: extractTweetMedia(tweet).length,
          },
        }));

        return this.tweets().bulkPut(data);
      })
      .catch(this.logError);
  }

  async upsertUsers(users: (Partial<User> & { rest_id: string })[], mergeMode?: boolean) {
    await this.ensureReady();
    return this.db
      .transaction('rw', this.users(), async () => {
        const restIds = users.map((u) => u.rest_id);
        const existing = await this.users().where('rest_id').anyOf(restIds).toArray();
        const existingMap = new Map(existing.map((u) => [u.rest_id, u]));

        const data: User[] = users.map((user) => {
          const prev = existingMap.get(user.rest_id);
          // In merge mode, all fields from the existing record are preserved (true upsert).
          // Otherwise the record is overwritten, except for preserved fields.
          const merged = mergeMode
            ? { ...prev, ...user }
            : {
                ...user,
                ...Object.fromEntries(
                  PRESERVED_USER_FIELDS.map((field) => [field, user[field] ?? prev?.[field]]),
                ),
              };
          return {
            ...merged,
            twe_private_fields: {
              created_at: +parseTwitterDateTime(user.core?.created_at),
              updated_at: Date.now(),
            },
          } as User;
        });

        return this.users().bulkPut(data);
      })
      .catch(this.logError);
  }

  async upsertCaptures(captures: Capture[]) {
    await this.ensureReady();
    return this.db
      .transaction('rw', this.captures(), () => {
        return this.captures().bulkPut(captures).catch(this.logError);
      })
      .catch(this.logError);
  }

  async deleteAllTweets() {
    await this.ensureReady();
    return this.tweets().clear().catch(this.logError);
  }

  async deleteAllUsers() {
    await this.ensureReady();
    return this.users().clear().catch(this.logError);
  }

  async deleteAllCaptures() {
    await this.ensureReady();
    return this.captures().clear().catch(this.logError);
  }

  private filterEmptyTweet(data: Tweet) {
    if (!data?.legacy) {
      logger.warn('Empty tweet found in DB', data);
      return false;
    }
    return true;
  }

  private filterEmptyUser(data: User) {
    if (!data?.core && !data?.legacy) {
      logger.warn('Empty user found in DB', data);
      return false;
    }
    return true;
  }

  /*
  |--------------------------------------------------------------------------
  | Migrations
  |--------------------------------------------------------------------------
  */

  async init() {
    // Indexes for the "tweets" table.
    const tweetIndexPaths: KeyPaths<Tweet>[] = [
      'rest_id',
      'twe_private_fields.created_at',
      'twe_private_fields.updated_at',
      'twe_private_fields.media_count',
      'core.user_results.result.core.screen_name',
      'legacy.favorite_count',
      'legacy.retweet_count',
      'legacy.bookmark_count',
      'legacy.quote_count',
      'legacy.reply_count',
      'views.count',
      'legacy.favorited',
      'legacy.retweeted',
      'legacy.bookmarked',
    ];

    // Indexes for the "users" table.
    const userIndexPaths: KeyPaths<UserLegacy>[] = [
      'rest_id',
      'twe_private_fields.created_at',
      'twe_private_fields.updated_at',
      'core.screen_name',
      'legacy.followers_count',
      'legacy.friends_count',
      'legacy.statuses_count',
      'legacy.favourites_count',
      'legacy.listed_count',
      'verification.verified_type',
      'is_blue_verified',
      'relationship_perspectives.following',
      'relationship_perspectives.followed_by',
    ];

    // Indexes for the "captures" table.
    const captureIndexPaths: KeyPaths<Capture>[] = [
      'id',
      'extension',
      'type',
      'created_at',
      'sort_index',
    ];

    // Take care of database schemas and versioning.
    // See: https://dexie.org/docs/Tutorial/Design#database-versioning
    try {
      // Per Dexie docs, a version with an upgrader attached must never be altered.
      // You need to keep versions that have an upgrader as long as there are code out there
      // that use a version lower than the upgrader-attached version.
      this.db
        .version(2)
        .stores({
          tweets: tweetIndexPaths.join(','),
          users: userIndexPaths.join(','),
          captures: 'id,extension,type,created_at',
        })
        .upgrade(async (tx) => {
          logger.info('Upgrading database schema...');
          await migration_20250609(tx);
          logger.info('Database upgraded');
        });

      // v3: adds sort_index index to captures for timeline ordering.
      this.db.version(DB_VERSION).stores({
        tweets: tweetIndexPaths.join(','),
        users: userIndexPaths.join(','),
        captures: captureIndexPaths.join(','),
      });

      await this.db.open();
      logger.info(`Database connected: ${this.db.name}`);
    } catch (error) {
      this.logError(error);
    }
  }

  private sortItems<T>(items: WithSortIndex<T>[]): WithSortIndex<T>[] {
    return [...items].sort((a, b) => compareSortIndex(a.sortIndex, b.sortIndex));
  }

  private sortCaptures(captures: Capture[]): Capture[] {
    return [...captures].sort((a, b) => {
      if (a.sort_index && b.sort_index) return compareSortIndex(a.sort_index, b.sort_index);
      if (a.sort_index) return -1;
      if (b.sort_index) return 1;
      return b.created_at - a.created_at;
    });
  }

  /*
  |--------------------------------------------------------------------------
  | Loggers
  |--------------------------------------------------------------------------
  */

  logError(error: unknown) {
    logger.error(`Database Error: ${(error as Error).message}`, error);
  }
}
