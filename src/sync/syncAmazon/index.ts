import { Notice } from 'obsidian';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import { isSameBook } from '~/fileManager/bookMatching';
import type { Book, KindleFile } from '~/models';
import { scrapeBooks, scrapeHighlightsForBook } from '~/scraper';
import { loadRemoteDom } from '~/scraper/loadRemoteDom';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

export default class SyncAmazon {
  constructor(private syncManager: SyncManager) {}

  public async startSync(): Promise<void> {
    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    syncCancellation.start('amazon');
    ee.emit('syncSessionStart', 'amazon');

    const success = await this.login();

    if (syncCancellation.isCancelled) {
      syncCancellation.complete();
      return;
    }

    if (!success) {
      syncCancellation.reset();
      return;
    }

    try {
      ee.emit('fetchingBooks');

      const remoteBooks = await scrapeBooks();

      if (syncCancellation.isCancelled) {
        syncCancellation.complete();
        return;
      }

      const booksToSync = this.syncManager.filterBooksToSync(remoteBooks);
      syncCancellation.setTotalCount(booksToSync.length);

      ee.emit('fetchingBooksSuccess', booksToSync, remoteBooks);

      if (booksToSync.length > 0) {
        await this.syncBooks(booksToSync);
      }

      if (syncCancellation.isCancelled) {
        syncCancellation.complete();
      } else {
        syncCancellation.reset();
        ee.emit('syncSessionSuccess');
      }
    } catch (error) {
      syncCancellation.reset();
      console.error('Error while trying fetch books and to sync', error);
      ee.emit('syncSessionFailure', String(error));
    }
  }

  public async resync(file: KindleFile): Promise<void> {
    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring resync request');
      return;
    }

    ee.emit('resyncBook', file);

    const success = await this.login();

    if (!success) {
      ee.emit('resyncFailure', file, 'Kindle: could not connect to Amazon');
      return;
    }

    try {
      const remoteBooks = await scrapeBooks();
      const remoteBook = remoteBooks.find((r) => isSameBook(file.frontmatter, r));

      if (!remoteBook) {
        throw new Error('This book is not in your Amazon notebook');
      }

      const highlights = await scrapeHighlightsForBook(remoteBook);

      const diffs = await this.syncManager.resyncBook(file, remoteBook, highlights);

      ee.emit('resyncComplete', file, diffs.length);
    } catch (error) {
      console.error('Error resyncing higlights for file', file, error);
      ee.emit('resyncFailure', file, String(error));
    }
  }

  private async login(): Promise<boolean> {
    ee.emit('startLogin');

    let success = false;

    try {
      // Cheap authenticated request: throws if the cookie is missing, expired or refused
      await loadRemoteDom(currentAmazonRegion().notebookUrl, 0, { log: false });
      settingsStore.actions.login();
      success = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Kindle: Amazon login check failed', error);
      new Notice(`Kindle: ${message}`, 8000);
    }

    ee.emit('loginComplete', success);

    return success;
  }

  private async syncBooks(books: Book[]): Promise<void> {
    for (const [index, book] of books.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      try {
        ee.emit('syncBook', book, index);

        const highlights = await scrapeHighlightsForBook(
          book,
          () => syncCancellation.isCancelled
        );
        await this.syncManager.syncBook(book, highlights);

        syncCancellation.incrementSynced();
        ee.emit('syncBookSuccess', book, highlights);

        if (index < books.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      } catch (error) {
        console.error('Error syncing book', book, error);
        ee.emit('syncBookFailure', book, String(error));
      }
    }
  }
}
