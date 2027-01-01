import { addIcon, Notice, Plugin, TFile } from 'obsidian';
import { get } from 'svelte/store';

import kindleIcon from '~/assets/kindleIcon.svg';
import { ConfirmDeleteModal } from '~/components/confirmDeleteModal';
import SyncModal from '~/components/syncModal';
import { store as syncModalStore } from '~/components/syncModal/store';
import { ee } from '~/eventEmitter';
import FileManager from '~/fileManager';
import { ClearStatusModal, findFilledStatus } from '~/fileManager/clearStatus';
import { removeDuplicateNotes } from '~/fileManager/removeDuplicates';
import { removeEmptyPages } from '~/fileManager/removeEmptyPages';
import { registerNotifications } from '~/notifications';
import { SettingsTab } from '~/settings';
import { initializeStores, settingsStore } from '~/store';
import {
  SyncAmazon,
  syncCancellation,
  SyncClipboard,
  SyncClippings,
  SyncManager,
} from '~/sync';
import { completeNotes } from '~/sync/completeNotes';
import { ClippingsPickerModal } from '~/sync/syncClippings/pickerModal';

addIcon('kindle', kindleIcon);

const SYNC_STATUS_MESSAGES: Record<string, string> = {
  'sync:login': 'Kindle: Connecting…',
  'sync:fetching-books': 'Kindle: Loading library…',
  'sync:syncing': 'Kindle: Syncing…',
  'sync:cancelling': 'Kindle: Cancelling…',
};

export default class KindlePlugin extends Plugin {
  private fileManager!: FileManager;
  private syncAmazon!: SyncAmazon;
  private syncClippings!: SyncClippings;
  private syncClipboard!: SyncClipboard;
  private ribbonIconEl!: HTMLElement;
  private statusBarEl!: HTMLElement;
  /** Notes Amazon had no data for in this session, so each sync does not ask again */
  private withoutData = new Set<string>();
  private storeUnsubscribe: (() => void) | undefined;

  public async onload(): Promise<void> {
    console.log('Kindle Highlights plugin: loading plugin', new Date().toLocaleString());

    this.fileManager = new FileManager(this.app.vault, this.app.metadataCache);
    const syncManager = new SyncManager(this.fileManager);

    await initializeStores(this, this.fileManager);

    this.syncAmazon = new SyncAmazon(syncManager);
    this.syncClippings = new SyncClippings(syncManager);
    this.syncClipboard = new SyncClipboard(this.app, syncManager);

    this.ribbonIconEl = this.addRibbonIcon('kindle', 'Sync your Kindle highlights', () => {
      this.showSyncModal();
    });

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass('mod-clickable');
    this.statusBarEl.onClickEvent(() => {
      this.showSyncModal();
    });

    this.storeUnsubscribe = syncModalStore.subscribe((state) => {
      const isSyncing = state.status.startsWith('sync:');
      const statusMessage = SYNC_STATUS_MESSAGES[state.status];

      if (isSyncing && state.status === 'sync:syncing' && state.currentJob) {
        const progress = `${state.currentJob.index + 1}/${state.totalBooks ?? '?'}`;
        this.statusBarEl.setText(`Kindle: Syncing ${progress}`);
      } else if (statusMessage) {
        this.statusBarEl.setText(statusMessage);
      } else {
        this.statusBarEl.setText('');
      }

      this.ribbonIconEl.toggleClass('kindle-ribbon-syncing', isSyncing);
    });

    this.addCommand({
      id: 'kindle-sync',
      name: 'Sync',
      callback: () => {
        this.showSyncModal();
      },
    });

    this.addCommand({
      id: 'kindle-import-clipboard',
      name: 'Import clipboard',
      callback: () => {
        this.syncClipboard.startSync().catch((error) => console.error(error));
      },
    });

    this.addCommand({
      id: 'kindle-import-clippings',
      name: 'Import file',
      callback: () => {
        // iOS only opens the file picker from a direct tap, so the command shows a button first
        new ClippingsPickerModal(this.app, () => {
          this.importFile();
        }).open();
      },
    });

    this.addCommand({
      id: 'kindle-complete-notes',
      name: 'Fill properties',
      callback: () => {
        this.fillProperties(this.bookNotes());
      },
    });

    this.addCommand({
      id: 'kindle-remove-empty-pages',
      name: 'Remove empty pages',
      callback: () => {
        removeEmptyPages(this.app, this.fileManager, this.bookNotes()).catch((error) => {
          console.error('Kindle: could not remove empty pages', error);
          new Notice(`Kindle: ${String(error)}`, 8000);
        });
      },
    });

    this.addCommand({
      id: 'kindle-clear-status',
      name: 'Limpar status lendo',
      callback: () => {
        findFilledStatus(this.fileManager, this.bookNotes())
          .then((files) => {
            if (files.length === 0) {
              new Notice('Kindle: nenhuma nota com status "lendo" para limpar');
            } else {
              new ClearStatusModal(this.app, this.fileManager, files).open();
            }
          })
          .catch((error) => {
            console.error('Kindle: could not look for status', error);
            new Notice(`Kindle: ${String(error)}`, 8000);
          });
      },
    });

    this.addCommand({
      id: 'kindle-remove-duplicates',
      name: 'Delete duplicates',
      callback: () => {
        removeDuplicateNotes(this.app, this.fileManager.getKindleFiles()).catch((error) =>
          console.error(error)
        );
      },
    });

    this.addCommand({
      id: 'kindle-migrate-properties',
      name: 'Migrate properties',
      callback: async () => {
        await this.migrateProperties();
      },
    });

    this.addSettingTab(new SettingsTab(this.app, this, this.fileManager));

    registerNotifications();
    this.registerEvents();

    // Check for sync on boot asynchronously to prevent blocking
    // Use setTimeout to defer this check until after initialization completes
    setTimeout(() => {
      try {
        if (get(settingsStore).syncOnBoot) {
          // Don't await - let it run in background
          this.startAmazonSync().catch((error) => {
            console.error('Error during sync on boot:', error);
          });
        }
      } catch (error) {
        // Silently fail if settings store isn't ready yet
        console.warn('Settings store not ready for sync on boot check:', error);
      }
    }, 100);
  }

  private registerEvents(): void {
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file) => {
        const kindleFile = this.fileManager.mapToKindleFile(file);
        if (kindleFile == null) {
          if (file instanceof TFile && this.fileManager.getOtherNotes().includes(file)) {
            menu.addItem((item) => {
              item
                .setTitle('Kindle: Fill properties')
                .setIcon('list-plus')
                .onClick(() => {
                  this.fillProperties([file]);
                });
            });
          }
          return;
        }

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Resync highlights')
            .setIcon('kindle')
            .setDisabled(kindleFile.book.asin == null)
            .onClick(async () => {
              await this.syncAmazon.resync(kindleFile);
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Fill properties')
            .setIcon('list-plus')
            .onClick(() => {
              this.fillProperties([kindleFile.file]);
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Ignore this book')
            .setIcon('eye-off')
            .onClick(() => {
              const title = kindleFile.frontmatter.title;
              const current = get(settingsStore).ignoredBooks ?? [];
              settingsStore.actions.setIgnoredBooks([...current, title]);
              console.log('Kindle: Ignored book:', title);
              new Notice('Book ignored: will be skipped on future syncs');
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Ignore and delete this book')
            .setIcon('trash')
            .onClick(async () => {
              const title = kindleFile.frontmatter.title;
              const modal = new ConfirmDeleteModal(this.app, title);
              const confirmed = await modal.confirm();

              if (!confirmed) {
                return;
              }

              // Add to ignore list BEFORE trash (failsafe)
              const current = get(settingsStore).ignoredBooks ?? [];
              settingsStore.actions.setIgnoredBooks([...current, title]);

              await this.app.vault.trash(kindleFile.file, false);
              console.log('Kindle: Ignored and deleted book:', title, kindleFile.file.path);
              new Notice('Book deleted and added to ignore list');
            });
        });
      })
    );

    this.app.workspace.onLayoutReady(() => {
      ee.emit('obsidianReady');
    });
  }

  private showSyncModal(): void {
    new SyncModal(this.app, {
      onOnlineSync: () => this.startAmazonSync(),
      onMyClippingsSync: () => this.importFile(),
      onClipboardSync: () => this.syncClipboard.startSync(),
    }).show();
  }

  private bookNotes(): TFile[] {
    return [
      ...this.fileManager.getKindleFiles().map((note) => note.file),
      ...this.fileManager.getOtherNotes(),
    ];
  }

  private fillProperties(files: TFile[]): void {
    const progress = new Notice('Kindle: looking for empty properties…', 0);

    completeNotes(this.fileManager, files, (file) =>
      progress.setMessage(`Kindle: ${file.basename}`)
    )
      .then(({ checked, filled, incomplete, failed }) => {
        if (checked === 0) {
          new Notice(
            'Kindle: no empty property to fill. Add one to the note, such as "pages", and leave it blank.',
            10000
          );
          return;
        }

        const list = (names: string[]) =>
          names.slice(0, 5).join(', ') + (names.length > 5 ? '…' : '');
        const lines = [`Kindle: ${filled} note${filled === 1 ? '' : 's'} filled in`];
        if (incomplete.length > 0) {
          lines.push(`Amazon has no data for: ${list(incomplete)}`);
        }
        if (failed.length > 0) {
          lines.push(`Could not reach Amazon for: ${list(failed)}`);
        }
        new Notice(lines.join('\n'), 10000);
      })
      .catch((error) => {
        console.error('Kindle: could not fill properties', error);
        new Notice(`Kindle: ${String(error)}`, 8000);
      })
      .finally(() => progress.hide());
  }

  private importFile(): void {
    this.syncClippings.startSync().catch((error) => {
      console.error('Kindle: could not read the file', error);
      new Notice(
        'Kindle: could not read the file. If it is in iCloud, download it first.',
        8000
      );
    });
  }

  private async startAmazonSync(): Promise<void> {
    await this.syncAmazon.startSync();

    // Books without new highlights are skipped by the sync, so complete their notes here
    const { amazonCookie, downloadBookMetadata } = get(settingsStore);
    if (amazonCookie && downloadBookMetadata) {
      const notes = this.fileManager
        .getKindleFiles()
        .filter((note) => note.book.asin && !this.withoutData.has(note.file.basename));
      const { incomplete } = await completeNotes(
        this.fileManager,
        notes.map((note) => note.file)
      );
      incomplete.forEach((name) => this.withoutData.add(name));
    }
  }

  private async migrateProperties(): Promise<void> {
    new Notice('Starting property migration...', 2000);

    try {
      const result = await this.fileManager.migrateToFlatProperties();

      if (result.migrated > 0) {
        new Notice(
          `Migration complete: ${result.migrated} file(s) migrated${
            result.failed > 0 ? `, ${result.failed} failed` : ''
          }`,
          5000
        );

        if (result.errors.length > 0) {
          console.warn('Migration errors:', result.errors);
        }
      } else if (result.failed > 0) {
        new Notice(
          `Migration failed for ${result.failed} file(s). Check console for details.`,
          5000
        );
        console.error('Migration errors:', result.errors);
      } else {
        new Notice('No files need migration. All files are already in the new format.', 3000);
      }
    } catch (error) {
      new Notice(`Migration error: ${String(error)}`, 5000);
      console.error('Migration error:', error);
    }
  }

  public onunload(): void {
    this.storeUnsubscribe?.();
    syncCancellation.reset();
    this.ribbonIconEl.removeClass('kindle-ribbon-syncing');
    this.statusBarEl.setText('');
    ee.removeAllListeners();
    console.log('Kindle Highlights plugin: unloading plugin', new Date().toLocaleString());
  }
}
