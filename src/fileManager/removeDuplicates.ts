import { App, Notice, TFile } from 'obsidian';

import { ConfirmModal } from '~/components/confirmModal';
import type { KindleFile } from '~/models';

import { isSameBook } from './bookMatching';

// Old versions named a colliding note "<name>-<Date.now()>.md" (13 digits)
const TimestampSuffix = /^(.+)-(\d{13})$/;

export type DuplicatePair = { duplicate: TFile; original: TFile };

/**
 * Finds notes created by the old duplicate handling. A note is only reported when
 * (a) it has the plugin's properties, (b) its name ends with "-<13 digit timestamp>",
 * and (c) the original note (same name without the suffix) exists and is the same book.
 * Anything else is left alone.
 */
export const findTimestampDuplicates = (
  kindleFiles: KindleFile[],
  getFile: (path: string) => unknown
): DuplicatePair[] => {
  const pairs: DuplicatePair[] = [];

  for (const kindleFile of kindleFiles) {
    const match = TimestampSuffix.exec(kindleFile.file.basename);
    if (!match) {
      continue;
    }

    const folder = kindleFile.file.parent?.path;
    const originalPath = `${folder && folder !== '/' ? `${folder}/` : ''}${match[1]}.md`;
    const original = getFile(originalPath);

    if (!(original instanceof TFile)) {
      continue;
    }

    const originalKindle = kindleFiles.find((f) => f.file.path === original.path);
    if (!originalKindle || !isSameBook(originalKindle.frontmatter, kindleFile.book)) {
      continue;
    }

    pairs.push({ duplicate: kindleFile.file, original });
  }

  return pairs;
};

export const removeTimestampDuplicates = async (
  app: App,
  kindleFiles: KindleFile[]
): Promise<number> => {
  const pairs = findTimestampDuplicates(kindleFiles, (path) =>
    app.vault.getAbstractFileByPath(path)
  );

  if (pairs.length === 0) {
    new Notice('Kindle: no duplicate notes found', 5000);
    return 0;
  }

  const preview = pairs
    .slice(0, 8)
    .map((p) => `• ${p.duplicate.name}`)
    .join('\n');
  const more = pairs.length > 8 ? `\n… and ${pairs.length - 8} more` : '';

  const confirmed = await new ConfirmModal(app, {
    title: `Delete ${pairs.length} duplicate note${pairs.length === 1 ? '' : 's'}?`,
    message: `These notes have a numeric suffix and an original with the same name. They will be moved to the trash.\n\n${preview}${more}`,
    confirmText: 'Move to trash',
    warning: true,
  }).confirm();

  if (!confirmed) {
    return 0;
  }

  for (const { duplicate } of pairs) {
    await app.fileManager.trashFile(duplicate);
  }

  new Notice(`Kindle: ${pairs.length} duplicate note(s) moved to the trash`, 6000);
  return pairs.length;
};
