import matter from 'gray-matter';
import { TFile, TFolder } from 'obsidian';

import type { Book, KindleFile } from '~/models';

import { isSameBook, normalizeAuthor } from './bookMatching';
import FileManager from './index';
import { findDuplicateNotes } from './removeDuplicates';

const makeFile = (path: string, content = ''): TFile & { content: string } => {
  const f = new TFile() as TFile & { content: string };
  f.path = path;
  f.name = path.split('/').pop();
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
    expect(isSameBook(fm, book({ id: '1', title: 'x', asin: undefined }))).toBe(true);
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

  it('does not match unrelated books whose 16-bit ids collide', () => {
    const fm = { bookId: '1', title: 'Inferno', author: 'Dan Brown' };
    const other = book({ id: '1', title: 'x', author: 'y', asin: undefined });
    expect(isSameBook(fm, other)).toBe(false);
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

describe('finding duplicate notes', () => {
  const kf = (file: TFile, bookData: Book): KindleFile => ({
    file,
    book: bookData,
    frontmatter: {
      bookId: bookData.id,
      title: bookData.title,
      author: bookData.author,
      asin: bookData.asin,
      bookImageUrl: undefined,
      highlightsCount: 1,
    },
  });
  const withCtime = (f: TFile, ctime: number) => {
    (f as unknown as { stat: { ctime: number; size: number } }).stat = { ctime, size: 1 };
    return f;
  };

  it('timestamp copy is removed, original kept', () => {
    const original = withCtime(makeFile('Kindle/Inferno.md'), 1);
    const dup = withCtime(makeFile('Kindle/Inferno-1796674249915.md'), 2);
    const groups = findDuplicateNotes(
      [kf(dup, book()), kf(original, book())],
      [original, dup]
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].keep.path).toBe('Kindle/Inferno.md');
    expect(groups[0].remove.map((f) => f.path)).toEqual(['Kindle/Inferno-1796674249915.md']);
  });

  it('ALL CAPS copy is removed even if it is older; mixed case is kept', () => {
    const caps = withCtime(makeFile('Kindle/ASSIM É QUE SE FALA.md'), 1);
    const normal = withCtime(makeFile('Kindle/Assim é que se fala.md'), 5);
    const b1 = book({
      id: '1',
      title: 'ASSIM É QUE SE FALA',
      author: 'MARCOS BAGNO',
      asin: undefined,
    });
    const b2 = book({
      id: '2',
      title: 'Assim é que se fala',
      author: 'Marcos Bagno',
      asin: undefined,
    });
    const groups = findDuplicateNotes([kf(caps, b1), kf(normal, b2)], [caps, normal]);
    expect(groups[0].keep.path).toBe('Kindle/Assim é que se fala.md');
    expect(groups[0].remove[0].path).toBe('Kindle/ASSIM É QUE SE FALA.md');
  });

  it('plugin note vs a note without plugin properties, name differing only by case', () => {
    const mine = withCtime(makeFile('Kindle/Assim é que se fala.md'), 1);
    const plugin = withCtime(makeFile('Kindle/ASSIM É QUE SE FALA.md'), 2);
    const b = book({ id: '1', title: 'ASSIM É QUE SE FALA', author: 'X', asin: undefined });
    const groups = findDuplicateNotes([kf(plugin, b)], [mine, plugin]);
    expect(groups[0].keep.path).toBe('Kindle/Assim é que se fala.md');
    expect(groups[0].remove[0].path).toBe('Kindle/ASSIM É QUE SE FALA.md');
  });

  it('leaves different books and unrelated notes alone', () => {
    const a = withCtime(makeFile('Kindle/Dune.md'), 1);
    const b = withCtime(makeFile('Kindle/Dune (Other).md'), 2);
    const other = withCtime(makeFile('Kindle/Sapiens.md'), 3);
    const groups = findDuplicateNotes(
      [
        kf(a, book({ id: '1', title: 'Dune', author: 'Frank Herbert', asin: 'D1' })),
        kf(b, book({ id: '2', title: 'Dune', author: 'Someone Else', asin: 'D2' })),
        kf(other, book({ id: '3', title: 'Sapiens', author: 'Harari', asin: 'S' })),
      ],
      [a, b, other]
    );
    expect(groups).toHaveLength(0);
  });
});

describe('disk lookup is case-insensitive', () => {
  it('finds "Assim é que se fala" when the book arrives as ALL CAPS', async () => {
    const existing = makeFile(
      'Assim é que se fala.md',
      note('5', 'Assim é que se fala', 'Marcos Bagno')
    );
    const { fm } = setup([existing]);
    const found = await fm.findKindleFileOnDisk(
      book({ id: '9', title: 'ASSIM É QUE SE FALA', author: 'MARCOS BAGNO', asin: undefined })
    );
    expect(found?.file.path).toBe('Assim é que se fala.md');
  });
});
