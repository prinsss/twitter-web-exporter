export * from './list';
export * from './tweet';
export * from './user';

export interface EntityURL {
  display_url: string;
  expanded_url: string;
  url: string;
  indices: number[];
}

/**
 * Wraps extracted data with its timeline sort index.
 */
export type WithSortIndex<T> = { data: T; sortIndex?: string };

/**
 * Represents a piece of data captured by an extension.
 */
export interface Capture {
  /** Unique identifier for the capture. */
  id: string;
  /** Name of extension that captured the data. */
  extension: string;
  /** Type of data captured. Possible values: `tweet`, `user`. */
  type: string;
  /** The index of the captured item. Use this to query actual data from the database. */
  data_key: string;
  /** Timestamp when the data was captured. */
  created_at: number;
  /** Timeline sort index returned by Twitter. Higher values appear first. */
  sort_index?: string;
}
