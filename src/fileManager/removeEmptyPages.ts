import { App, Notice, TFile } from 'obsidian';

import { ConfirmModal } from '~/components/confirmModal';
import type FileManager from '~/fileManager';
import { removeEmptyProperty } from '~/utils';

const withoutEmptyPages = (note: string): string => removeEmptyProperty(note, 'pages');

/**
 * Deletes the `pages` property from book notes where it has no value, so "Fill properties" stops
 * looking for books Amazon does not have. Runs only after the user confirms the list.
 */
export const removeEmptyPages = async (
  app: App,
  fileManager: FileManager,
  files: TFile[]
): Promise<void> => {
  const affected: TFile[] = [];
  for (const file of files) {
    const content = await fileManager.readNote(file);
    if (withoutEmptyPages(content) !== content) {
      affected.push(file);
    }
  }

  if (affected.length === 0) {
    new Notice('Kindle: no note with an empty "pages"');
    return;
  }

  const count = `${affected.length} note${affected.length === 1 ? '' : 's'}`;
  const confirmed = await new ConfirmModal(app, {
    title: `Remove empty "pages" from ${count}?`,
    message: `Only the empty property is removed:\n${affected
      .map((file) => file.basename)
      .join(', ')}`,
    confirmText: 'Remove',
    warning: true,
  }).confirm();

  if (!confirmed) {
    return;
  }

  for (const file of affected) {
    // read again: the note may have changed while the dialog was open
    const content = await fileManager.readNote(file);
    const updated = withoutEmptyPages(content);
    if (updated !== content) {
      await fileManager.writeNote(file, updated);
    }
  }

  new Notice(`Kindle: removed empty "pages" from ${count}`);
};
