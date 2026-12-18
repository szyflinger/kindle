import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type { BookHighlight, SyncMode } from '~/models';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

/**
 * Shared flow for syncs that do not talk to Amazon (My Clippings file, Safari bookmarklet):
 * parse the user-provided data, then write every book through the SyncManager.
 */
export const runLocalImport = async (
  syncManager: SyncManager,
  mode: SyncMode,
  sourceLabel: string,
  parse: () => BookHighlight[] | Promise<BookHighlight[]>
): Promise<void> => {
  if (syncCancellation.isActive) {
    console.warn('Kindle: Sync already in progress, ignoring request');
    return;
  }

  syncCancellation.start(mode);

  try {
    ee.emit('syncSessionStart', mode);

    ee.emit('syncLog', `Reading ${sourceLabel}…`);
    const bookHighlights = await parse();
    ee.emit(
      'syncLog',
      `Parsed ${bookHighlights.length} book${
        bookHighlights.length === 1 ? '' : 's'
      } from ${sourceLabel}`
    );

    const ignoredLower = (get(settingsStore).ignoredBooks ?? [])
      .map((t) => t.toLowerCase().trim())
      .filter((t) => t !== '');

    syncCancellation.setTotalCount(bookHighlights.length);

    for (const { book, highlights } of bookHighlights) {
      if (syncCancellation.isCancelled) {
        break;
      }

      const titleLower = book.title.toLowerCase().trim();
      if (
        ignoredLower.length > 0 &&
        ignoredLower.some((pattern) => titleLower.includes(pattern))
      ) {
        continue;
      }

      await syncManager.syncBook(book, highlights);
      syncCancellation.incrementSynced();
    }

    if (syncCancellation.isCancelled) {
      syncCancellation.complete();
    } else {
      syncCancellation.reset();
      ee.emit('syncSessionSuccess');
    }
  } catch (error) {
    syncCancellation.reset();
    const message = `Error reading ${sourceLabel}.\n\n${String(error)}`;
    ee.emit('syncSessionFailure', message);
    console.error(message);
  }
};
