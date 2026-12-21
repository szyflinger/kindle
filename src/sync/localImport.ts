import { Notice } from 'obsidian';
import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type { Book, BookHighlight, KindleFile, SyncMode } from '~/models';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { createEnricher } from '~/sync/enrichBooks';
import { syncCancellation } from '~/sync/syncCancellation';

const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const isIgnored = (title: string): boolean =>
  (get(settingsStore).ignoredBooks ?? [])
    .map((t) => t.toLowerCase().trim())
    .some((pattern) => pattern !== '' && title.toLowerCase().includes(pattern));

/** A file may spell title and author differently: the note keeps the ones it already has */
const keepIdentity = (book: Book, note: KindleFile | undefined): Book =>
  note?.frontmatter.title
    ? {
        ...book,
        id: note.frontmatter.bookId,
        title: note.frontmatter.title,
        author: note.frontmatter.author ?? book.author,
      }
    : book;

/**
 * Shared flow for syncs that do not talk to Amazon (My Clippings, Kindle app export, Safari
 * bookmarklet): parse the user-provided data, then write every book through the SyncManager.
 */
export const runLocalImport = async (
  syncManager: SyncManager,
  mode: SyncMode,
  sourceLabel: string,
  parse: () => BookHighlight[]
): Promise<void> => {
  if (syncCancellation.isActive) {
    new Notice('Kindle: a sync is already running');
    return;
  }

  syncCancellation.start(mode);

  // The import can be started from the command palette, with no window showing its progress
  const progress = new Notice('Kindle: reading file…', 0);

  try {
    ee.emit('syncSessionStart', mode);
    ee.emit('syncLog', `Reading ${sourceLabel}…`);

    const all = parse();
    if (all.length === 0) {
      throw new Error('No highlights found in it');
    }

    const books = all.filter(({ book }) => !isIgnored(book.title));
    const enrich = createEnricher();
    let added = 0;
    let failed = 0;

    syncCancellation.setTotalCount(books.length);
    ee.emit(
      'fetchingBooksSuccess',
      books.map((b) => b.book),
      all.map((b) => b.book)
    );

    for (const [index, { book, highlights }] of books.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      progress.setMessage(`Kindle: ${index + 1}/${books.length} · ${book.title}`);
      ee.emit('syncBook', book, index);

      try {
        const note = await syncManager.findNote(book);
        const complete = keepIdentity(await enrich(book, note), note);

        added += await syncManager.syncBook(complete, highlights);
        syncCancellation.incrementSynced();
        ee.emit('syncBookSuccess', complete, highlights);
      } catch (error) {
        // one bad book must not stop the others
        failed += 1;
        console.error('Error importing book', book, error);
        ee.emit('syncBookFailure', book, String(error));
      }
    }

    if (syncCancellation.isCancelled) {
      syncCancellation.complete();
      return;
    }

    syncCancellation.reset();
    ee.emit('syncSessionSuccess');
    new Notice(
      `Kindle: ${plural(books.length - failed, 'book')}, ${plural(added, 'new highlight')}` +
        (failed > 0 ? `, ${failed} failed` : ''),
      6000
    );
  } catch (error) {
    syncCancellation.reset();
    const reason = error instanceof Error ? error.message : String(error);
    ee.emit('syncSessionFailure', `Kindle: could not import ${sourceLabel}. ${reason}`);
    console.error(`Error importing ${sourceLabel}`, error);
  } finally {
    progress.hide();
  }
};
