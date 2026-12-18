import { Book, groupToBooks, readMyClippingsFile } from '@hadynz/kindle-clippings';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';

import { isNotebookHtml, parseNotebookHtml } from './parseNotebookHtml';

const toBookHighlight = (book: Book): BookHighlight => {
  return {
    book: {
      id: hash(book.title),
      title: book.title,
      author: book.author,
    },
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

export const parseBooks = (clippingsFileContent: string): BookHighlight[] => {
  if (isNotebookHtml(clippingsFileContent)) {
    return parseNotebookHtml(clippingsFileContent);
  }

  const parsedRows = readMyClippingsFile(clippingsFileContent);
  const books = groupToBooks(parsedRows);

  return books.map(toBookHighlight);
};
