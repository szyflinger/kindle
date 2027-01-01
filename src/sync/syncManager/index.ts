import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, BookMetadata, Highlight, KindleFile } from '~/models';
import { DefaultFileTemplate, getRenderers } from '~/rendering';
import { scrapeBookMetadata } from '~/scraper';
import { settingsStore } from '~/store';
import {
  bookProperties,
  emptyProperties,
  filledProperties,
  fillEmptyProperties,
} from '~/utils';

import type { DiffResult } from '../diffManager';
import { DiffManager } from '../diffManager';
import { isKnownProperty, needsProductPage, renderKnownProperties } from '../knownProperties';

import { diffBooks } from './diffBooks';

const emptyFrontmatter = (keys: string[]): string =>
  `---\n${keys.map((key) => `${key}:`).join('\n')}\n---\n`;

export default class SyncManager {
  constructor(private fileManager: FileManager) {
    this.fileManager = fileManager;
  }

  public filterBooksToSync(remoteBooks: Book[]): Book[] {
    const lastSyncDate = get(settingsStore).lastSyncDate;
    const ignoredBooks = get(settingsStore).ignoredBooks ?? [];
    const vaultBooks = this.fileManager.getKindleFiles();

    const booksToSync = diffBooks(
      remoteBooks,
      vaultBooks.map((v) => v.book),
      lastSyncDate
    );

    if (ignoredBooks.length === 0) {
      return booksToSync;
    }

    const ignoredLower = ignoredBooks
      .map((t) => t.toLowerCase().trim())
      .filter((t) => t !== '');
    return booksToSync.filter((book) => {
      const titleLower = book.title.toLowerCase().trim();
      return !ignoredLower.some((pattern) => titleLower.includes(pattern));
    });
  }

  /** The note this book already has in the vault, if any */
  public async findNote(book: Book): Promise<KindleFile | undefined> {
    return (
      this.fileManager.getKindleFile(book) ??
      (await this.fileManager.findKindleFileOnDisk(book)) ??
      (await this.fileManager.findOwnNote(book))
    );
  }

  /** Creates or updates the book's note. Returns how many highlights were added. */
  public async syncBook(book: Book, highlights: Highlight[]): Promise<number> {
    if (highlights.length === 0) {
      return 0; // No highlights for book. Skip sync
    }

    const file = await this.findNote(book);

    if (file == null) {
      await this.createBook(book, highlights);
      return highlights.length;
    }

    return (await this.resyncBook(file, book, highlights)).length;
  }

  public async resyncBook(
    file: KindleFile,
    remoteBook: Book,
    remoteHighlights: Highlight[]
  ): Promise<DiffResult[]> {
    const diffManager = await DiffManager.create(this.fileManager, file);

    const diffs = diffManager.diff(remoteHighlights);
    const valueSources = await this.renderForEmptyProperties(
      diffManager.content,
      remoteBook,
      remoteHighlights
    );

    await diffManager.applyDiffs(remoteBook, remoteHighlights, diffs, valueSources);

    return diffs;
  }

  /**
   * Renders the book again so properties still empty in its note can be filled in. The product
   * page is only downloaded when one of them depends on it.
   */
  private async renderForEmptyProperties(
    note: string,
    book: Book,
    highlights: Highlight[]
  ): Promise<string[]> {
    const { fileTemplate } = get(settingsStore);
    // Fixed text in the template, such as "status: lendo", is a starting value for new notes.
    // In a note that already exists, empty is the user's choice.
    const fromBook = bookProperties(fileTemplate || DefaultFileTemplate);
    const empty = emptyProperties(note).filter(
      (key) => fromBook.includes(key) || isKnownProperty(key)
    );
    if (empty.length === 0) {
      return [];
    }

    const render = (metadata?: BookMetadata): string =>
      getRenderers().fileRenderer.render({ book, highlights, metadata });

    const withoutMetadata = render();
    const filledAlready = filledProperties(withoutMetadata);
    const probe = filledProperties(
      render({ pages: '1', isbn: '1', publicationDate: '1', publisher: '1', authorUrl: '1' })
    );
    const needsMetadata = empty.some(
      (k) => needsProductPage(k) || (probe.includes(k) && !filledAlready.includes(k))
    );
    const metadata = needsMetadata ? await this.syncMetadata(book) : undefined;

    return [
      fillEmptyProperties(
        emptyFrontmatter(empty),
        needsMetadata ? render(metadata) : withoutMetadata,
        fromBook
      ),
      // properties the user added to the note but not to the template
      renderKnownProperties(empty, book, metadata),
    ];
  }

  private async createBook(book: Book, highlights: Highlight[]): Promise<void> {
    const metadata = await this.syncMetadata(book);

    const content = getRenderers().fileRenderer.render({ book, highlights, metadata });

    await this.fileManager.createFile(book, metadata, content, highlights.length);
  }

  private async syncMetadata(book: Book): Promise<BookMetadata> {
    let metadata: BookMetadata;

    try {
      if (get(settingsStore).downloadBookMetadata && book.asin) {
        metadata = await scrapeBookMetadata(book);
      }
    } catch (error) {
      console.error(`Couldn't download metadata for ${book.title}`, error);
    }

    return metadata;
  }
}
