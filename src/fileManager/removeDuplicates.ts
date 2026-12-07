import { App, Notice, TFile } from 'obsidian';

import { ConfirmModal } from '~/components/confirmModal';
import type { KindleFile } from '~/models';

import {
  isSameBook,
  normalizeShortTitle,
  stripTimestampSuffix,
  TimestampSuffix,
} from './bookMatching';

export type DuplicateGroup = { keep: TFile; remove: TFile[] };

const isAllCaps = (name: string): boolean =>
  name !== name.toLowerCase() && name === name.toUpperCase();

const stem = stripTimestampSuffix;

/** Lower is better: the note we keep is the "most original-looking" one */
const rank = (file: TFile): number[] => [
  TimestampSuffix.test(file.basename) ? 1 : 0,
  isAllCaps(stem(file.basename)) ? 1 : 0,
  file.stat?.ctime ?? 0,
];

const compare = (a: number[], b: number[]): number => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return 0;
};

const folderOf = (file: TFile): string => file.parent?.path ?? '';

/**
 * Finds notes that are copies of another note of the same book:
 *  1. plugin notes for the same book (same id / ASIN / title + author) — including
 *     "-<timestamp>" copies and ALL CAPS vs normal-case titles;
 *  2. a plugin note whose name only differs in case/accents/numeric suffix from a note that
 *     has no plugin properties (e.g. the user's own copy of the note).
 * Only notes carrying the plugin's properties are ever proposed for removal.
 */
export const findDuplicateNotes = (
  kindleFiles: KindleFile[],
  allMarkdownFiles: TFile[]
): DuplicateGroup[] => {
  const groups: DuplicateGroup[] = [];
  const handled = new Set<string>();
  const ordered = [...kindleFiles].sort((a, b) => compare(rank(a.file), rank(b.file)));

  // 1) same book among plugin notes
  for (const keeper of ordered) {
    if (handled.has(keeper.file.path)) {
      continue;
    }

    const copies = ordered.filter(
      (other) =>
        other !== keeper &&
        !handled.has(other.file.path) &&
        folderOf(other.file) === folderOf(keeper.file) &&
        isSameBook(keeper.frontmatter, other.book)
    );

    if (copies.length > 0) {
      handled.add(keeper.file.path);
      copies.forEach((c) => handled.add(c.file.path));
      groups.push({ keep: keeper.file, remove: copies.map((c) => c.file) });
    }
  }

  // 2) plugin note vs. a note without plugin properties and an almost identical name
  const kindlePaths = new Set(kindleFiles.map((k) => k.file.path));
  for (const kindle of ordered) {
    if (handled.has(kindle.file.path)) {
      continue;
    }

    const key = normalizeShortTitle(stem(kindle.file.basename));
    const original = allMarkdownFiles.find(
      (f) =>
        !kindlePaths.has(f.path) &&
        f.path !== kindle.file.path &&
        folderOf(f) === folderOf(kindle.file) &&
        key !== '' &&
        normalizeShortTitle(stem(f.basename)) === key
    );

    if (original) {
      handled.add(kindle.file.path);
      groups.push({ keep: original, remove: [kindle.file] });
    }
  }

  return groups;
};

export const removeDuplicateNotes = async (
  app: App,
  kindleFiles: KindleFile[]
): Promise<number> => {
  const groups = findDuplicateNotes(kindleFiles, app.vault.getMarkdownFiles());
  const toRemove = groups.flatMap((g) => g.remove.map((file) => ({ file, keep: g.keep })));

  if (toRemove.length === 0) {
    new Notice('Kindle: no duplicate notes found', 5000);
    return 0;
  }

  const preview = toRemove
    .slice(0, 8)
    .map((r) => `• ${r.file.name}  (keeps: ${r.keep.name})`)
    .join('\n');
  const more = toRemove.length > 8 ? `\n… and ${toRemove.length - 8} more` : '';

  const confirmed = await new ConfirmModal(app, {
    title: `Delete ${toRemove.length} duplicate note${toRemove.length === 1 ? '' : 's'}?`,
    message: `These notes are copies of another note of the same book. They will be moved to the trash and the next sync fills in anything missing in the note that is kept.\n\n${preview}${more}`,
    confirmText: 'Move to trash',
    warning: true,
  }).confirm();

  if (!confirmed) {
    return 0;
  }

  for (const { file } of toRemove) {
    await app.fileManager.trashFile(file);
  }

  new Notice(`Kindle: ${toRemove.length} duplicate note(s) moved to the trash`, 6000);
  return toRemove.length;
};
