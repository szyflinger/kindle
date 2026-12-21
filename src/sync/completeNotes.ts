import { currentAmazonRegion } from '~/amazonRegion';
import type FileManager from '~/fileManager';
import type { KindleFile } from '~/models';
import { scrapeBookMetadata } from '~/scraper';
import { createEnricher } from '~/sync/enrichBooks';
import { emptyProperties, fillEmptyProperties } from '~/utils';

import { isKnownProperty, needsProductPage, renderKnownProperties } from './knownProperties';

export type CompletionResult = {
  /** Notes that got at least one value */
  filled: number;
  /** Notes that still have an empty property the plugin knows about */
  incomplete: string[];
  /** Notes where Amazon could not be reached */
  failed: string[];
};

/**
 * Fills empty properties (pages, publisher, ISBN, cover…) of existing notes from Amazon's public
 * pages. Needs neither the cookie nor new highlights.
 */
export const completeNotes = async (
  fileManager: FileManager,
  notes: KindleFile[],
  onProgress: (note: KindleFile) => void = () => undefined
): Promise<CompletionResult> => {
  const result: CompletionResult = { filled: 0, incomplete: [], failed: [] };
  const enrich = createEnricher();

  for (const note of notes) {
    const content = await fileManager.readFile(note);
    const empty = emptyProperties(content).filter(isKnownProperty);
    if (empty.length === 0) {
      continue;
    }

    onProgress(note);
    let updated = content;

    try {
      const book = await enrich(
        {
          ...note.book,
          imageUrl: note.frontmatter.bookImageUrl,
          url: note.book.asin
            ? `https://${currentAmazonRegion().hostname}/dp/${note.book.asin}`
            : undefined,
        },
        note
      );
      const metadata =
        book.asin && empty.some(needsProductPage) ? await scrapeBookMetadata(book) : undefined;

      updated = fillEmptyProperties(content, renderKnownProperties(empty, book, metadata));
      if (updated !== content) {
        await fileManager.writeFile(note, updated);
        result.filled += 1;
      }
    } catch (error) {
      console.error('Kindle: could not complete', note.file.path, error);
      result.failed.push(note.file.basename);
      continue;
    }

    if (emptyProperties(updated).some(isKnownProperty)) {
      result.incomplete.push(note.file.basename);
    }
  }

  return result;
};
