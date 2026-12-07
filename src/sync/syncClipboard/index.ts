import { App, Notice } from 'obsidian';

import type { SyncManager } from '~/sync';
import { runLocalImport } from '~/sync/localImport';

import { isBookmarkletPayload, parsePayload } from './parsePayload';
import { PasteModal } from './pasteModal';

export default class SyncClipboard {
  constructor(private app: App, private syncManager: SyncManager) {}

  public async startSync(): Promise<void> {
    let text = '';

    try {
      // Must run straight from the tap that triggered the sync: iOS only allows it on a gesture
      text = await navigator.clipboard.readText();
    } catch {
      // Permission denied or unsupported: fall back to manual paste
    }

    if (!isBookmarkletPayload(text)) {
      const pasted = await new PasteModal(this.app).prompt();

      if (pasted === null) {
        return;
      }

      text = pasted;
    }

    if (!isBookmarkletPayload(text)) {
      new Notice('Kindle: that is not data exported by the bookmarklet', 6000);
      return;
    }

    await runLocalImport(this.syncManager, 'clipboard', 'Safari export', () =>
      parsePayload(text)
    );
  }
}
