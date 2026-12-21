import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { Book, KindleFile } from '~/models';
import { amazonLookupEnabled, findBookOnAmazon } from '~/scraper/findBookOnAmazon';
import { parseImageUrl } from '~/scraper/scrapeBooks';

const MAX_FAILURES = 3;
const PAUSE_MS = 800;

/**
 * Books that come from a file only have a title and author. This returns a function that gets
 * the ASIN, cover and link of each one: from the note it already has, or else from Amazon.
 * After a few failures in a row (captcha, offline) it stops asking Amazon for that import.
 */
export const createEnricher = (): ((book: Book, note?: KindleFile) => Promise<Book>) => {
  let failures = 0;
  let lastRequest = 0;

  return async (book, note) => {
    if (book.asin) {
      return book;
    }

    const known = note?.frontmatter;
    if (known?.asin) {
      return {
        ...book,
        asin: known.asin,
        imageUrl: known.bookImageUrl,
        url: `https://${currentAmazonRegion().hostname}/dp/${known.asin}`,
      };
    }

    if (!amazonLookupEnabled() || failures >= MAX_FAILURES) {
      return book;
    }

    const wait = lastRequest + PAUSE_MS - Date.now();
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }

    try {
      ee.emit('syncLog', `Looking up on Amazon…`);
      const match = await findBookOnAmazon(book.title, book.author);
      failures = 0;

      if (!match) {
        ee.emit('syncLog', `Not found on Amazon: ${book.title}`);
        return book;
      }

      return {
        ...book,
        asin: match.asin,
        url: match.url,
        imageUrl: match.imageUrl ? parseImageUrl(match.imageUrl) : undefined,
      };
    } catch (error) {
      // never block the import because a lookup failed (captcha, offline…)
      failures += 1;
      console.warn('Kindle: Amazon lookup failed', error);
      ee.emit('syncLog', `Amazon lookup failed: ${String(error)}`);
      return book;
    } finally {
      lastRequest = Date.now();
    }
  };
};
