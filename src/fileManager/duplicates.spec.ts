import matter from 'gray-matter';
import { TFile, TFolder } from 'obsidian';

import type { Book, KindleFile } from '~/models';

import { isSameBook, normalizeAuthor } from './bookMatching';
import FileManager from './index';
import { findTimestampDuplicates } from './removeDuplicates';

const makeFile = (path: string, content = ''): TFile & { content: string } => {
  const f = new TFile() as TFile & { content: string };
  f.path = path;
  f.name = path.split('/').pop() ;
  f.basename = f.name.replace(/\.md$/, '');
  const folder = new TFolder();
  folder.path = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '/';
  f.parent = folder;
  f.content = content;
  return f;
};

const note = (id: string, title: string, author: string, asin?: string) =>
  matter.stringify('body', {
    'kindle-bookId': id,
    'kindle-title': title,
    'kindle-author': author,
    ...(asin ? { 'kindle-asin': asin } : {}),
  });

const book = (over: Partial<Book> = {}): Book => ({
  id: '111',
  title: 'Inferno',
  author: 'Dan Brown',
  asin: 'B000',
  ...over,
});

const setup = (files: (TFile & { content: string })[]) => {
  const vault = {
    getMarkdownFiles: () => files,
    getAbstractFileByPath: (p: string) => files.find((f) => f.path === p) ?? null,
    read: (f: TFile & { content: string }) => Promise.resolve(f.content),
  };
  const fm = new FileManager(vault as never, {} as never);
  return { vault, fm };
};

describe('book matching', () => {
  it('matches by id, asin, or same short title + author', () => {
    const fm = { bookId: '1', title: 'Inferno', author: 'Dan Brown', asin: 'A' };
    expect(isSameBook(fm, book({ id: '1', title: 'x', author: 'y', asin: undefined }))).toBe(
      true
    );
    expect(isSameBook(fm, book({ id: '2', title: 'Other', author: 'Z', asin: 'A' }))).toBe(
      true
    );
    expect(
      isSameBook(
        fm,
        book({ id: '2', title: 'Inferno: Um romance', author: 'Brown, Dan', asin: 'B' })
      )
    ).toBe(true);
    expect(
      isSameBook(fm, book({ id: '2', title: 'Inferno', author: 'Dante Alighieri', asin: 'B' }))
    ).toBe(false);
  });

  it('normalizes author order, case and accents', () => {
    expect(normalizeAuthor('Clear, James')).toBe(normalizeAuthor('james  CLEAR'));
    expect(normalizeAuthor('José Saramago')).toBe(normalizeAuthor('Jose Saramago'));
  });
});

describe('FileManager duplicates', () => {
  it('finds an existing note on disk even if the metadata cache has not indexed it', async () => {
    const existing = makeFile('Inferno.md', note('999', 'Inferno: Um romance', 'Dan Brown'));
    const { fm } = setup([existing]);
    const found = await fm.findKindleFileOnDisk(book({ id: '111', asin: undefined }));
    expect(found?.file.path).toBe('Inferno.md');
  });

  it('never creates a timestamp name: a different book with the same name gets "(Author)"', async () => {
    const other = makeFile('Inferno.md', note('7', 'Inferno', 'Dante Alighieri'));
    const { fm, vault } = setup([other]);
    const created: string[] = [];
    (vault as unknown as { create: (p: string) => Promise<void> }).create = (p) => {
      created.push(p);
      return Promise.resolve();
    };
    await fm.createFile(book(), {}, 'content', 1);
    expect(created[0]).toBe('Inferno (Dan Brown).md');
    expect(created[0]).not.toMatch(/\d{13}/);
  });

  it('on a later sync, finds the "(Author)" note instead of creating another', async () => {
    const first = makeFile('Inferno.md', note('7', 'Inferno', 'Dante Alighieri'));
    const second = makeFile(
      'Inferno (Dan Brown).md',
      note('111', 'Inferno', 'Dan Brown', 'B000')
    );
    const { fm } = setup([first, second]);
    const found = await fm.findKindleFileOnDisk(book());
    expect(found?.file.path).toBe('Inferno (Dan Brown).md');
  });
});

describe('removing old timestamp duplicates', () => {
  const kf = (file: TFile, bookData: Book): KindleFile => ({
    file,
    book: bookData,
    frontmatter: {
      bookId: bookData.id,
      title: bookData.title,
      author: bookData.author,
      asin: bookData.asin,
    },
  });

  it('only pairs suffixed notes whose original exists and is the same book', () => {
    const original = makeFile('Kindle/Inferno.md');
    const dup = makeFile('Kindle/Inferno-1796674249915.md');
    const lonely = makeFile('Kindle/Sapiens-1796674249915.md'); // no original -> keep
    const different = makeFile('Kindle/Dune-1796674249915.md');
    const dune = makeFile('Kindle/Dune.md');
    const all = [original, dup, lonely, different, dune];
    const files: KindleFile[] = [
      kf(original, book()),
      kf(dup, book()),
      kf(lonely, book({ id: '5', title: 'Sapiens', author: 'Harari', asin: 'S' })),
      kf(different, book({ id: '8', title: 'Dune', author: 'Someone Else', asin: 'D2' })),
      kf(dune, book({ id: '9', title: 'Dune', author: 'Frank Herbert', asin: 'D1' })),
    ];

    const pairs = findTimestampDuplicates(files, (p) => all.find((f) => f.path === p));
    expect(pairs.map((p) => p.duplicate.path)).toEqual(['Kindle/Inferno-1796674249915.md']);
  });
});
