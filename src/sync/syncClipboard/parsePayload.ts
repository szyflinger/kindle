import { get } from 'svelte/store';

import { AmazonRegions, regionFromHost } from '~/amazonRegion';
import type { AmazonAccountRegion, BookHighlight, Highlight } from '~/models';
import { parseAuthor, parseImageUrl, parseToDateString } from '~/scraper/scrapeBooks';
import { settingsStore } from '~/store';
import { mergeBooks } from '~/sync/mergeBooks';
import { hash } from '~/utils';

/** JSON produced by the Safari bookmarklet (see bookmarklet/kindle-export.js) */
export type BookmarkletPayload = {
  v: 1;
  host: string;
  books: {
    asin: string;
    title: string;
    author?: string;
    imageUrl?: string;
    lastAnnotatedDate?: string;
    highlights: {
      text?: string;
      note?: string;
      color?: string;
      location?: string;
      page?: string;
    }[];
  }[];
};

const COLORS = ['pink', 'blue', 'yellow', 'orange'];

export const isBookmarkletPayload = (text: string): boolean => {
  try {
    const data = JSON.parse(text.trim()) as Partial<BookmarkletPayload>;
    return data?.v === 1 && Array.isArray(data.books);
  } catch {
    return false;
  }
};

export const parsePayload = (text: string): BookHighlight[] => {
  const payload = JSON.parse(text.trim()) as BookmarkletPayload;

  if (payload?.v !== 1 || !Array.isArray(payload.books)) {
    throw new Error('Clipboard does not contain Kindle bookmarklet data');
  }

  const region: AmazonAccountRegion =
    regionFromHost(payload.host) ?? get(settingsStore).amazonRegion;
  const hostname = AmazonRegions[region].hostname;

  const parsed = payload.books.map(
    ({ asin, title, author, imageUrl, lastAnnotatedDate, highlights }) => {
      const cleanTitle = title.trim();

      return {
        book: {
          id: hash(cleanTitle),
          asin,
          title: cleanTitle,
          author: parseAuthor(author ?? ''),
          url: `https://${hostname}/dp/${asin}`,
          imageUrl: imageUrl ? parseImageUrl(imageUrl) : undefined,
          lastAnnotatedDate: lastAnnotatedDate
            ? parseToDateString(lastAnnotatedDate, region)
            : undefined,
        },
        highlights: highlights
          .filter((h) => h.text || h.note)
          .map(
            (h): Highlight => ({
              id: hash(h.text?.trim() ?? ''),
              text: h.text?.trim() ?? '',
              color: COLORS.includes(h.color ?? '') ? (h.color as Highlight['color']) : null,
              location: h.location || undefined,
              page: h.page || null,
              note: h.note || undefined,
            })
          ),
      };
    }
  );

  // Two library entries of one book (e.g. two editions) must become one note, not two
  return mergeBooks(parsed);
};
