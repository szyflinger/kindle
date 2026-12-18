import { ee } from '~/eventEmitter';
import type { BookHighlight } from '~/models';
import { amazonLookupEnabled, findBookOnAmazon } from '~/scraper/findBookOnAmazon';
import { parseImageUrl } from '~/scraper/scrapeBooks';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Books that come from a file (My Clippings / app export) only have a title and author.
 * Look each one up on Amazon to get the ASIN, cover and link; the regular metadata step then
 * fills pages, ISBN, publisher and publication date.
 */
export const enrichBooks = async (books: BookHighlight[]): Promise<BookHighlight[]> => {
  if (!amazonLookupEnabled()) {
    return books;
  }

  for (const [index, entry] of books.entries()) {
    if (entry.book.asin) {
      continue;
    }

    try {
      ee.emit('syncLog', `Looking up “${entry.book.title}” on Amazon…`);
      const match = await findBookOnAmazon(entry.book.title, entry.book.author);

      if (match) {
        entry.book.asin = match.asin;
        entry.book.url = match.url;
        entry.book.imageUrl = match.imageUrl ? parseImageUrl(match.imageUrl) : undefined;
      } else {
        ee.emit('syncLog', `Not found on Amazon: ${entry.book.title}`);
      }
    } catch (error) {
      // never block the import because a lookup failed (captcha, offline…)
      console.warn('Kindle: Amazon lookup failed', error);
    }

    if (index < books.length - 1) {
      await sleep(800);
    }
  }

  return books;
};
