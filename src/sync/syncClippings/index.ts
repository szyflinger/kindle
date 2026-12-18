import type { SyncManager } from '~/sync';
import { enrichBooks } from '~/sync/enrichBooks';
import { runLocalImport } from '~/sync/localImport';

import { openDialog } from './openDialog';
import { parseBooks } from './parseBooks';

export default class SyncKindleClippings {
  constructor(private syncManager: SyncManager) {}

  public async startSync(clippingsContent?: string): Promise<void> {
    let canceled = false;
    if (typeof clippingsContent === 'undefined') {
      [clippingsContent, canceled] = await openDialog();
    }

    if (canceled) {
      return;
    }

    const content = clippingsContent;
    await runLocalImport(this.syncManager, 'my-clippings', 'My Clippings file', () =>
      enrichBooks(parseBooks(content))
    );
  }
}
