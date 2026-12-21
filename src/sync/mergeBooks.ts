import { isSameBook } from '~/fileManager/bookMatching';
import type { BookHighlight } from '~/models';

/** Joins entries of the same book, e.g. one book exported twice or present in two files */
export const mergeBooks = (books: BookHighlight[]): BookHighlight[] => {
  const merged: BookHighlight[] = [];

  for (const entry of books) {
    const existing = merged.find((m) =>
      isSameBook({ ...m.book, bookId: m.book.id }, entry.book)
    );

    if (!existing) {
      merged.push({ ...entry, highlights: [...entry.highlights] });
      continue;
    }

    const isKnown = (id: string, text: string) =>
      existing.highlights.some((h) => h.id === id && h.text === text);
    existing.highlights.push(...entry.highlights.filter((h) => !isKnown(h.id, h.text)));
  }

  return merged;
};
