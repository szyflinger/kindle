import type { Book, KindleFrontmatter } from '~/models';
import { shortenTitle } from '~/utils';

const SyncingStateKey = 'kindle-sync';
const PropertyPrefix = 'kindle-';

const fold = (value: string): string =>
  (value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "Clear, James", "James Clear" and "James  CLEAR" all become "clear james" */
export const normalizeAuthor = (author: string): string =>
  fold(author)
    .split(/[^a-z0-9]+/)
    .filter((t) => t !== '')
    .sort()
    .join(' ');

/** Same author if either is unknown, or one's name tokens are contained in the other's */
export const sameAuthor = (a: string, b: string): boolean => {
  const ta = normalizeAuthor(a).split(' ').filter(Boolean);
  const tb = normalizeAuthor(b).split(' ').filter(Boolean);

  if (ta.length === 0 || tb.length === 0) {
    return true;
  }

  const [small, large] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return small.every((t) => large.includes(t));
};

// Old versions named a colliding note "<name>-<Date.now()>.md" (13 digits)
export const TimestampSuffix = /^(.+)-(\d{13})$/;

export const stripTimestampSuffix = (basename: string): string =>
  basename.replace(TimestampSuffix, '$1');

export const normalizeShortTitle = (title: string): string =>
  fold(shortenTitle(String(title ?? '')))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Book ids are 16-bit hashes of the title, so two unrelated titles can share one. An equal id
 * only counts when the title or the author agrees (either may have been edited in the note).
 */
export const sameBookId = (
  a: { id: string; title?: string; author?: string },
  b: { id: string; title?: string; author?: string }
): boolean =>
  a.id != null &&
  String(a.id) === String(b.id) &&
  (!a.title ||
    !b.title ||
    normalizeShortTitle(a.title) === normalizeShortTitle(b.title) ||
    sameAuthor(a.author, b.author));

/**
 * Two entries are the same book if they share the book id or ASIN, or if they have the same
 * short title and author (e.g. two editions of "Inferno" by Dan Brown, or a title that differs
 * slightly between the Amazon notebook and My Clippings).
 */
export const isSameBook = (
  existing: Pick<KindleFrontmatter, 'bookId' | 'title' | 'author'> & { asin?: string },
  book: Pick<Book, 'id' | 'title' | 'author' | 'asin'>
): boolean => {
  if (sameBookId({ ...existing, id: existing.bookId }, book)) {
    return true;
  }

  if (existing.asin && book.asin && existing.asin === book.asin) {
    return true;
  }

  return (
    normalizeShortTitle(existing.title) !== '' &&
    normalizeShortTitle(existing.title) === normalizeShortTitle(book.title) &&
    sameAuthor(existing.author, book.author)
  );
};

/** Reads the plugin's properties from parsed YAML (flat `kindle-*` or legacy nested `kindle-sync`) */
export const kindleFrontmatterFromData = (
  data: Record<string, unknown> | undefined
): KindleFrontmatter | undefined => {
  if (!data) {
    return undefined;
  }

  const nested = data[SyncingStateKey] as KindleFrontmatter | undefined;
  if (nested?.bookId) {
    return nested;
  }

  if (data[`${PropertyPrefix}bookId`]) {
    return {
      bookId: data[`${PropertyPrefix}bookId`] as string,
      title: data[`${PropertyPrefix}title`] as string,
      author: data[`${PropertyPrefix}author`] as string,
      asin: data[`${PropertyPrefix}asin`] as string | undefined,
      lastAnnotatedDate: data[`${PropertyPrefix}lastAnnotatedDate`] as string | undefined,
      bookImageUrl: data[`${PropertyPrefix}bookImageUrl`] as string | undefined,
      highlightsCount: data[`${PropertyPrefix}highlightsCount`] as number | undefined,
    };
  }

  return undefined;
};
