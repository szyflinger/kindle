import matter from 'gray-matter';
import { MetadataCache, normalizePath, TAbstractFile, TFile, TFolder, Vault } from 'obsidian';
import { get } from 'svelte/store';

import type { Book, BookMetadata, KindleFile, KindleFrontmatter } from '~/models';
import { sanitizeForObsidian } from '~/rendering/renderer/fileNameRenderer';
import { settingsStore } from '~/store';
import { linkText, mergeFrontmatter, readFrontmatter } from '~/utils';

import {
  isSameBook,
  kindleFrontmatterFromData,
  normalizeShortTitle,
  sameAuthor,
  sameBookId,
  stripTimestampSuffix,
} from './bookMatching';
import { bookFilePath, bookToFrontMatter, frontMatterToBook } from './mappers';

const SyncingStateKey = 'kindle-sync';
const PropertyPrefix = 'kindle-';

export default class FileManager {
  constructor(private vault: Vault, private metadataCache: MetadataCache) {}

  public async readFile(file: KindleFile): Promise<string> {
    // not cachedRead: the content is modified and written back
    return await this.vault.read(file.file);
  }

  public async readNote(file: TFile): Promise<string> {
    return await this.vault.read(file);
  }

  public async writeNote(file: TFile, content: string): Promise<void> {
    await this.vault.modify(file, content);
  }

  public getKindleFile(book: Book): KindleFile | undefined {
    const allSyncedFiles = this.getKindleFiles();

    // Exact id first, then ASIN / same title+author (so a renamed or re-edited book is not duplicated)
    const kindleFile =
      allSyncedFiles.find((file) =>
        sameBookId({ ...file.frontmatter, id: file.frontmatter.bookId }, book)
      ) ?? allSyncedFiles.find((file) => isSameBook(file.frontmatter, book));

    return kindleFile == null ? undefined : { ...kindleFile, book };
  }

  /**
   * Looks for an existing note of this book straight on disk (not through Obsidian's metadata
   * cache, which can be stale right after startup or after a file was just created).
   */
  public async findKindleFileOnDisk(
    book: Book,
    metadata?: BookMetadata
  ): Promise<KindleFile | undefined> {
    const candidates = this.candidatePaths(book, metadata);
    const folder = candidates[0].includes('/')
      ? candidates[0].slice(0, candidates[0].lastIndexOf('/'))
      : '';
    const wanted = normalizeShortTitle(book.title);

    // Exact candidate names first, then same-folder notes whose name differs only by case,
    // accents or an old numeric suffix (e.g. "ASSIM É QUE SE FALA" vs "Assim é que se fala")
    const files = [
      ...candidates.map((p) => this.vault.getAbstractFileByPath(p)),
      ...this.vault
        .getMarkdownFiles()
        .filter(
          (f) =>
            (f.parent?.path === folder || (folder === '' && f.parent?.path === '/')) &&
            normalizeShortTitle(stripTimestampSuffix(f.basename)) === wanted
        ),
    ];

    for (const file of new Set(files)) {
      if (!(file instanceof TFile)) {
        continue;
      }

      const path = file.path;

      try {
        const { data } = matter(await this.vault.read(file));
        const frontmatter = kindleFrontmatterFromData(data);

        if (frontmatter && isSameBook(frontmatter, book)) {
          return { file, frontmatter, book };
        }
      } catch (error) {
        console.warn(`Kindle: could not read ${path}`, error);
      }
    }

    return undefined;
  }

  /**
   * Looks for a note about this book that the user made some other way (by hand, from Google
   * Books…), so its highlights go there instead of into a second note.
   */
  public async findOwnNote(book: Book): Promise<KindleFile | undefined> {
    const wanted = normalizeShortTitle(book.title);
    const isWanted = (title: unknown): boolean =>
      wanted !== '' &&
      typeof title !== 'object' &&
      normalizeShortTitle(title as string) === wanted;

    for (const file of this.getOtherNotes()) {
      const cached = this.metadataCache.getFileCache(file)?.frontmatter;
      if (!isWanted(file.basename) && !isWanted(cached?.title) && !isWanted(cached?.livro)) {
        continue;
      }

      const data = readFrontmatter(await this.vault.read(file));
      const author = linkText(data.autor) ?? linkText(data.author);
      if (kindleFrontmatterFromData(data) || !sameAuthor(author, book.author)) {
        continue;
      }

      return {
        file,
        frontmatter: {
          bookId: book.id,
          title: book.title,
          author: book.author,
          asin: linkText(data.asin),
          bookImageUrl: book.imageUrl,
        } as KindleFrontmatter,
        book,
      };
    }

    return undefined;
  }

  public mapToKindleFile(fileOrFolder: TAbstractFile): KindleFile | undefined {
    try {
      if (fileOrFolder instanceof TFolder) {
        return undefined;
      }

      const file = fileOrFolder as TFile;

      // Check if metadata cache is available - if not, return undefined to prevent blocking
      if (!this.metadataCache) {
        return undefined;
      }

      const fileCache = this.metadataCache.getFileCache(file);

      // File cache can be undefined if this file was just created and not yet cached by Obsidian
      // Try both nested format (legacy) and flat format (new)
      let kindleFrontmatter: KindleFrontmatter | undefined;

      if (fileCache?.frontmatter) {
        // Try nested format first (legacy support)
        kindleFrontmatter = fileCache.frontmatter[SyncingStateKey] as
          | KindleFrontmatter
          | undefined;

        // If not found, try flat format (new Obsidian properties format)
        if (!kindleFrontmatter && fileCache.frontmatter[`${PropertyPrefix}bookId`]) {
          kindleFrontmatter = {
            bookId: fileCache.frontmatter[`${PropertyPrefix}bookId`] as string,
            title: fileCache.frontmatter[`${PropertyPrefix}title`] as string,
            author: fileCache.frontmatter[`${PropertyPrefix}author`] as string,
            asin: fileCache.frontmatter[`${PropertyPrefix}asin`] as string | undefined,
            lastAnnotatedDate: fileCache.frontmatter[`${PropertyPrefix}lastAnnotatedDate`] as
              | string
              | undefined,
            bookImageUrl: fileCache.frontmatter[`${PropertyPrefix}bookImageUrl`] as
              | string
              | undefined,
            highlightsCount: fileCache.frontmatter[`${PropertyPrefix}highlightsCount`] as
              | number
              | undefined,
          };
        }
      }

      if (kindleFrontmatter == null) {
        return undefined;
      }

      const book = frontMatterToBook(kindleFrontmatter);

      return { file, frontmatter: kindleFrontmatter, book };
    } catch (error) {
      // Silently return undefined on error to prevent blocking
      return undefined;
    }
  }

  public getKindleFiles(): KindleFile[] {
    try {
      // Safety check: if settings store isn't ready, return empty array
      // This prevents blocking during plugin initialization
      let highlightsFolder: string;
      try {
        highlightsFolder = get(settingsStore).highlightsFolder;
      } catch (error) {
        // Settings store not ready yet, return empty to prevent blocking
        console.warn('Settings store not ready, skipping file scan');
        return [];
      }

      // Safety check: if vault isn't ready, return empty array
      if (!this.vault || !this.metadataCache) {
        return [];
      }

      // Get files directly from the highlights folder if possible
      const folderPath = normalizePath(highlightsFolder === '/' ? '' : highlightsFolder);

      let filesInFolder: TFile[] = [];

      try {
        // Try to get the folder directly and its files
        if (folderPath !== '') {
          const folder = this.vault.getAbstractFileByPath(folderPath);
          if (folder instanceof TFolder) {
            // Get all markdown files recursively from this folder
            const getAllFilesInFolder = (folder: TFolder): TFile[] => {
              const files: TFile[] = [];
              for (const child of folder.children) {
                if (child instanceof TFile && child.extension === 'md') {
                  files.push(child);
                } else if (child instanceof TFolder) {
                  files.push(...getAllFilesInFolder(child));
                }
              }
              return files;
            };
            filesInFolder = getAllFilesInFolder(folder);
          }
        } else {
          // For root folder, we need to scan all files but filter for root only
          // This is less efficient but necessary for root folder
          const allMarkdownFiles = this.vault.getMarkdownFiles();
          filesInFolder = allMarkdownFiles.filter((file) => {
            const filePath = normalizePath(file.path);
            // File is in root if it has no '/' separator (just filename)
            return !filePath.includes('/');
          });
        }
      } catch (error) {
        // Fallback: if direct folder access fails, use filtered approach
        console.warn('Error accessing folder directly, using fallback method:', error);
        try {
          const allMarkdownFiles = this.vault.getMarkdownFiles();
          filesInFolder = allMarkdownFiles.filter((file) => {
            try {
              const filePath = normalizePath(file.path);
              if (folderPath === '') {
                return !filePath.includes('/');
              }
              return filePath.startsWith(folderPath + '/') || filePath === folderPath;
            } catch {
              return false;
            }
          });
        } catch (fallbackError) {
          console.warn('Fallback method also failed:', fallbackError);
          return [];
        }
      }

      // If no files, return early
      if (filesInFolder.length === 0) {
        return [];
      }

      // Limit the number of files we process to prevent blocking
      // Process files in smaller batches
      const maxFilesToProcess = 1000;
      const filesToProcess = filesInFolder.slice(0, maxFilesToProcess);

      return filesToProcess
        .map((file) => {
          try {
            return this.mapToKindleFile(file);
          } catch (error) {
            // Silently skip files that can't be parsed to prevent blocking
            return undefined;
          }
        })
        .filter((file) => file != null);
    } catch (error) {
      console.error('Error getting Kindle files:', error);
      return [];
    }
  }

  /**
   * Notes in the books folder that were not created by this plugin (e.g. from Google Books).
   * None when the folder is the vault root, where any note could be anything.
   */
  public getOtherNotes(): TFile[] {
    const folder = normalizePath(get(settingsStore).highlightsFolder);
    if (folder === '' || folder === '/') {
      return [];
    }

    return this.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(`${folder}/`) && !this.mapToKindleFile(file));
  }

  public async createFile(
    book: Book,
    metadata: BookMetadata,
    content: string,
    highlightsCount: number
  ): Promise<void> {
    const filePath = this.generateUniqueFilePath(book, metadata);
    const frontmatterContent = this.generateBookContent(book, content, highlightsCount);

    try {
      await this.vault.create(filePath, frontmatterContent);
      // Give Obsidian time to process the new file and update metadata cache
      // This helps prevent performance issues when syncing many books
      await new Promise((resolve) => setTimeout(resolve, 50));
    } catch (error) {
      console.error(`Error writing new file (path="${filePath})"`);
      throw error;
    }
  }

  public async updateFile(
    kindleFile: KindleFile,
    remoteBook: Book,
    content: string,
    highlightsCount: number
  ): Promise<boolean> {
    const frontmatterContent = this.generateBookContent(remoteBook, content, highlightsCount);

    if (frontmatterContent === (await this.vault.read(kindleFile.file))) {
      return false; // nothing changed: don't touch the file's modified date
    }

    try {
      await this.vault.modify(kindleFile.file, frontmatterContent);
      // Give Obsidian time to process the file update and update metadata cache
      // This helps prevent performance issues when syncing many books
      await new Promise((resolve) => setTimeout(resolve, 50));
    } catch (error) {
      console.error(`Error modifying file (path="${kindleFile.file.path}")`);
      throw error;
    }

    return true;
  }

  /**
   * Generate book content by combining both book (a) book markdown and
   * (b) rendered book highlights
   * Uses flat properties format compatible with Obsidian's properties system
   */
  private generateBookContent(book: Book, content: string, highlightsCount: number): string {
    const frontmatter = bookToFrontMatter(book, highlightsCount);

    // Use flat properties format for better Obsidian compatibility
    const flatProperties: Record<string, any> = {
      [`${PropertyPrefix}bookId`]: frontmatter.bookId,
      [`${PropertyPrefix}title`]: frontmatter.title,
      [`${PropertyPrefix}author`]: frontmatter.author,
      [`${PropertyPrefix}highlightsCount`]: frontmatter.highlightsCount,
    };

    // Only add optional fields if they exist
    if (frontmatter.asin) {
      flatProperties[`${PropertyPrefix}asin`] = frontmatter.asin;
    }
    if (frontmatter.lastAnnotatedDate) {
      flatProperties[`${PropertyPrefix}lastAnnotatedDate`] = frontmatter.lastAnnotatedDate;
    }
    if (frontmatter.bookImageUrl) {
      flatProperties[`${PropertyPrefix}bookImageUrl`] = frontmatter.bookImageUrl;
    }

    return mergeFrontmatter(content, flatProperties);
  }

  /**
   * Deterministic names for a book: "Title", "Title (Author)", "Title (ASIN)", "Title (2)"…
   * The same book always maps to the same list, so a later sync finds the note it created.
   */
  private candidatePaths(book: Book, metadata?: BookMetadata): string[] {
    const basePath = bookFilePath(book, metadata);
    const stem = basePath.replace(/\.md$/, '');
    const author = sanitizeForObsidian(book.author ?? '');

    const paths = [basePath];
    if (author !== '') {
      paths.push(`${stem} (${author}).md`);
    }
    if (book.asin) {
      paths.push(`${stem} (${book.asin}).md`);
    }
    for (let n = 2; n <= 9; n++) {
      paths.push(`${stem} (${n}).md`);
    }

    return [...new Set(paths.map((p) => normalizePath(p)))];
  }

  private generateUniqueFilePath(book: Book, metadata: BookMetadata): string {
    const taken = new Set(this.vault.getMarkdownFiles().map((f) => f.path.toLowerCase()));
    const paths = this.candidatePaths(book, metadata);

    return (
      paths.find((p) => !taken.has(p.toLowerCase())) ??
      paths[0].replace(/\.md$/, ` (${book.id}).md`)
    );
  }

  /**
   * Migrate existing files from nested kindle-sync format to flat properties format
   * This converts old files that have kindle-sync: {...} to individual kindle-* properties
   */
  public async migrateToFlatProperties(): Promise<{
    migrated: number;
    failed: number;
    errors: string[];
  }> {
    const kindleFiles = this.getKindleFiles();
    let migrated = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const kindleFile of kindleFiles) {
      try {
        const fileCache = this.metadataCache.getFileCache(kindleFile.file);

        // Check if file uses old nested format
        if (fileCache?.frontmatter?.[SyncingStateKey]) {
          // File uses old format, migrate it
          const oldFrontmatter = fileCache.frontmatter[SyncingStateKey] as KindleFrontmatter;

          // Read the file content
          const fileContent = await this.vault.read(kindleFile.file);

          // Parse frontmatter
          const { data, content } = matter(fileContent);

          // Remove the old nested property
          const newData = { ...data };
          delete newData[SyncingStateKey];

          // Add flat properties
          const flatProperties: Record<string, any> = {
            [`${PropertyPrefix}bookId`]: oldFrontmatter.bookId,
            [`${PropertyPrefix}title`]: oldFrontmatter.title,
            [`${PropertyPrefix}author`]: oldFrontmatter.author,
            [`${PropertyPrefix}highlightsCount`]: oldFrontmatter.highlightsCount,
          };

          // Add optional fields
          if (oldFrontmatter.asin) {
            flatProperties[`${PropertyPrefix}asin`] = oldFrontmatter.asin;
          }
          if (oldFrontmatter.lastAnnotatedDate) {
            flatProperties[`${PropertyPrefix}lastAnnotatedDate`] =
              oldFrontmatter.lastAnnotatedDate;
          }
          if (oldFrontmatter.bookImageUrl) {
            flatProperties[`${PropertyPrefix}bookImageUrl`] = oldFrontmatter.bookImageUrl;
          }

          // Merge with existing properties (preserving other properties)
          const mergedData = { ...newData, ...flatProperties };

          // Reconstruct file with new frontmatter
          const updatedContent = matter.stringify(content, mergedData);

          // Write back to file
          await this.vault.modify(kindleFile.file, updatedContent);

          // Give Obsidian time to process
          await new Promise((resolve) => setTimeout(resolve, 50));

          migrated++;
        } else if (fileCache?.frontmatter?.[`${PropertyPrefix}bookId`]) {
          // File already uses new format, skip
          continue;
        }
      } catch (error) {
        failed++;
        const errorMsg = `Failed to migrate ${kindleFile.file.path}: ${String(error)}`;
        errors.push(errorMsg);
        console.error(errorMsg);
      }
    }

    return { migrated, failed, errors };
  }
}
