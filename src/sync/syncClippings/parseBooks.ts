import { Book, groupToBooks, readMyClippingsFile } from '@hadynz/kindle-clippings';

import type { BookHighlight, Highlight } from '~/models';
import { mergeBooks } from '~/sync/mergeBooks';
import { hash } from '~/utils';

import { authorInReadingOrder, parseClippingMetadata, utcToLocal } from './clippingsMetadata';
import { FILE_SEPARATOR, isNotebookHtml, parseNotebookHtml } from './parseNotebookHtml';

const toBookHighlight = (book: Book): BookHighlight => {
  const title = book.title.normalize('NFC');

  return {
    book: { id: hash(title), title, author: authorInReadingOrder(book.author) },
    highlights: book.annotations
      .filter((entry) => entry.type === 'HIGHLIGHT' || entry.type === 'UNKNOWN')
      .map(
        (entry): Highlight => ({
          id: hash(entry.content),
          text: entry.content,
          note: entry.note,
          location: entry.location?.display,
          page: entry.page?.display,
          createdDate: entry.createdDate,
        })
      ),
  };
};

// The library keeps the original line, but declares it private
const metadataLine = (block: unknown): string =>
  (block as { rawBlock: { metadataLine: string } }).rawBlock.metadataLine;

const parseClippings = (content: string): BookHighlight[] => {
  const blocks = readMyClippingsFile(content);

  for (const block of blocks) {
    const { page, location, createdDate } = parseClippingMetadata(metadataLine(block));

    if (page !== undefined || location !== undefined) {
      const pageNumber = Number(page) || undefined;
      block.page = page ? { from: pageNumber, to: pageNumber, display: page } : undefined;
      block.location = location;
    }
    block.dateOfCreation = createdDate ?? utcToLocal(block.dateOfCreation);
  }

  const books = groupToBooks(blocks);

  // The library only attaches notes by location; PDFs have pages alone, and a note without a
  // highlight would be lost
  for (const block of blocks.filter((b) => b.type === 'NOTE' && b.content !== '')) {
    const book = books.find((b) => b.title === block.title);
    if (!book || book.annotations.some((a) => a.note === block.content)) {
      continue;
    }

    const samePage =
      block.location === undefined &&
      block.page !== undefined &&
      book.annotations.find((a) => !a.note && a.page?.display === block.page.display);

    if (samePage) {
      samePage.note = block.content;
    }
  }

  return books.map(toBookHighlight).filter((b) => b.highlights.length > 0);
};

/** Accepts My Clippings.txt, Kindle app HTML exports, or any mix of them */
export const parseBooks = (fileContents: string): BookHighlight[] =>
  mergeBooks(
    fileContents
      .split(FILE_SEPARATOR)
      .flatMap((content) =>
        isNotebookHtml(content) ? parseNotebookHtml(content) : parseClippings(content)
      )
  );
