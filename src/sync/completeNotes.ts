import type { TFile } from 'obsidian';

import { currentAmazonRegion } from '~/amazonRegion';
import type FileManager from '~/fileManager';
import type { Book } from '~/models';
import { scrapeBookMetadata } from '~/scraper';
import { findAnyEdition } from '~/scraper/findBookOnAmazon';
import { parseImageUrl } from '~/scraper/scrapeBooks';
import { emptyProperties, fillEmptyProperties, readFrontmatter } from '~/utils';

import {
  isKnownProperty,
  isWantedProperty,
  needsProductPage,
  renderKnownProperties,
} from './knownProperties';

export type CompletionResult = {
  /** Notes with an empty property the plugin knows about */
  checked: number;
  /** Notes that got at least one value */
  filled: number;
  /** Notes that still have such a property empty */
  incomplete: string[];
  /** Notes where Amazon could not be reached */
  failed: string[];
};

const PAUSE_MS = 800;
const MAX_FAILURES = 3;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

const asText = (value: unknown): string | undefined => {
  const first: unknown = Array.isArray(value) ? value.flat(3)[0] : value;
  return typeof first === 'string' || typeof first === 'number'
    ? String(first)
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
        .trim() || undefined
    : undefined;
};

/**
 * What the note says about its book. Notes made by hand or by other plugins have no `kindle-*`
 * properties; their file name is the most reliable title.
 */
const bookFromNote = (file: TFile, content: string): Book & { isbn?: string } => {
  const data = readFrontmatter(content);
  const asin = asText(data['kindle-asin']) ?? asText(data.asin);

  return {
    id: '',
    title: asText(data['kindle-title']) ?? file.basename,
    author: asText(data.autor) ?? asText(data.author) ?? asText(data['kindle-author']),
    asin,
    url: asin ? `https://${currentAmazonRegion().hostname}/dp/${asin}` : undefined,
    imageUrl: asText(data['kindle-bookImageUrl']),
    isbn: asText(data.isbn)?.replace(/[^\dXx]/g, '') || undefined,
  };
};

/**
 * Fills empty properties (pages, publisher, cover…) of book notes from Amazon's public pages.
 * Needs neither the cookie nor new highlights, and works on notes this plugin did not create.
 */
export const completeNotes = async (
  fileManager: FileManager,
  files: TFile[],
  onProgress: (file: TFile) => void = () => undefined
): Promise<CompletionResult> => {
  const result: CompletionResult = { checked: 0, filled: 0, incomplete: [], failed: [] };
  let failuresInARow = 0;

  for (const file of files) {
    const content = await fileManager.readNote(file);
    const empty = emptyProperties(content);
    if (!empty.some(isWantedProperty)) {
      continue;
    }

    result.checked += 1;
    if (failuresInARow >= MAX_FAILURES) {
      result.failed.push(file.basename);
      continue;
    }

    onProgress(file);
    if (result.checked > 1) {
      await pause();
    }

    try {
      const { isbn, ...known } = bookFromNote(file, content);
      let book: Book = known;

      if (!book.asin) {
        const match = await findAnyEdition(book.title, book.author, isbn, pause);
        book = match
          ? {
              ...book,
              ...match,
              imageUrl: match.imageUrl ? parseImageUrl(match.imageUrl) : undefined,
            }
          : book;
      }

      const metadata =
        book.asin && empty.some(needsProductPage) ? await scrapeBookMetadata(book) : undefined;
      failuresInARow = 0;

      const updated = fillEmptyProperties(
        content,
        renderKnownProperties(empty.filter(isKnownProperty), book, metadata)
      );
      if (updated !== content) {
        await fileManager.writeNote(file, updated);
        result.filled += 1;
      }
      if (emptyProperties(updated).some(isWantedProperty)) {
        result.incomplete.push(file.basename);
      }
    } catch (error) {
      failuresInARow += 1;
      console.error('Kindle: could not complete', file.path, error);
      result.failed.push(file.basename);
    }
  }

  return result;
};
