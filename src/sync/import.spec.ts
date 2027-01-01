import { Notice, requestUrl, TFile, TFolder } from 'obsidian';

import FileManager from '~/fileManager';
import { clearStatusOf, findFilledStatus } from '~/fileManager/clearStatus';
import type { Highlight } from '~/models';
import { settingsStore } from '~/store';
import { readFrontmatter } from '~/utils';

import { parseBooks } from './syncClippings/parseBooks';
import { FILE_SEPARATOR } from './syncClippings/parseNotebookHtml';
import { completeNotes } from './completeNotes';
import { runLocalImport } from './localImport';
import SyncManager from './syncManager';

// newer than the installed jest types
type AsyncTimers = { advanceTimersByTimeAsync: (ms: number) => Promise<void> };
type MemoryFile = TFile & { content: string };

const kindleNotes = (fileManager: FileManager) =>
  fileManager.getKindleFiles().map((note) => note.file);

const createVault = (initial: Record<string, string> = {}) => {
  const root = new TFolder();
  root.path = '/';
  const files: MemoryFile[] = [];
  const add = (path: string, content: string) => {
    const file = new TFile() as MemoryFile;
    Object.assign(file, { path, name: path, basename: path.replace(/\.md$/, ''), content });
    file.parent = root;
    files.push(file);
  };
  Object.entries(initial).forEach(([path, content]) => add(path, content));

  const modify = jest.fn((file: MemoryFile, content: string) => {
    file.content = content;
    return Promise.resolve();
  });

  const vault = {
    getMarkdownFiles: () => files,
    getAbstractFileByPath: (path: string) => files.find((f) => f.path === path) ?? null,
    read: (file: MemoryFile) => Promise.resolve(file.content),
    create: (path: string, content: string) => Promise.resolve(add(path, content)),
    modify,
  };
  const cache = {
    getFileCache: (file: MemoryFile) => ({ frontmatter: readFrontmatter(file.content) }),
  };
  const fileManager = new FileManager(vault as never, cache as never);
  const sync = new SyncManager(fileManager);
  const read = (path: string) => files.find((f) => f.path === path)?.content;

  return { files, modify, sync, read, fileManager };
};

const clip = (title: string, meta: string, text: string) =>
  `\ufeff${title}\r\n- ${meta}\r\n\r\n${text}\r\n==========\r\n`;

const DATE = 'Adicionado: sexta-feira, 18 de dezembro de 2026 01:35:10';

const SEARCH = `<div data-component-type="s-search-result" data-asin="B07C82TMMD">
  <img class="s-image" src="https://m.media-amazon.com/images/I/x._AC_UY218_.jpg">
  <h2><span>Superinteligência: Caminhos, perigos, estratégias</span></h2>Nick Bostrom</div>`;

const PRODUCT = `
<div id="rpi-attribute-book_details-ebook_pages"><div class="rpi-attribute-value">512 páginas</div></div>
<div id="rpi-attribute-book_details-publisher"><div class="rpi-attribute-value">Darkside Books</div></div>`;

const amazon = requestUrl as unknown as jest.Mock;
const run = (sync: SyncManager, content: string) =>
  runLocalImport(sync, 'my-clippings', 'the file', () => parseBooks(content));

const h = (id: string, text: string, page?: string): Highlight => ({ id, text, page });

beforeEach(() => {
  amazon.mockReset();
  amazon.mockImplementation(({ url }: { url: string }) =>
    Promise.resolve({ status: 200, text: url.includes('/s?k=') ? SEARCH : PRODUCT })
  );
  (Notice as unknown as { messages: string[] }).messages = [];
  settingsStore.actions.setHighlightTemplate('');
  settingsStore.actions.setFileTemplate('');
});

describe('My Clippings in Portuguese', () => {
  it('reads month, local time, page, location and author', () => {
    const [entry] = parseBooks(
      clip(
        'Livro (Bostrom, Nick)',
        `Seu destaque na página 12 | posição 218-219 | ${DATE}`,
        'A'
      )
    );
    expect(entry.book.author).toBe('Nick Bostrom');
    expect(entry.highlights[0]).toMatchObject({ page: '12', location: '218' });
    expect(entry.highlights[0].createdDate).toEqual(new Date(2026, 11, 18, 1, 35, 10));
  });

  it('does not confuse page and location when there is only one', () => {
    const [byPage] = parseBooks(clip('A (B)', `Seu destaque na página 7 | ${DATE}`, 'x'));
    const [byLocation] = parseBooks(
      clip('Sem autor', `Seu destaque ou posição 9 | ${DATE}`, 'x')
    );
    expect([byPage.highlights[0].page, byPage.highlights[0].location]).toEqual([
      '7',
      undefined,
    ]);
    expect([byLocation.highlights[0].page, byLocation.highlights[0].location]).toEqual([
      undefined,
      '9',
    ]);
  });

  it('attaches notes of page-only documents and still reads English files', () => {
    const [pdf] = parseBooks(
      clip('P (Q)', `Seu destaque na página 7 | ${DATE}`, 'texto') +
        clip('P (Q)', `Sua nota na página 7 | ${DATE}`, 'minha nota')
    );
    expect(pdf.highlights[0].note).toBe('minha nota');

    const [en] = parseBooks(
      clip(
        'A (B)',
        'Your Highlight on page 3 | Location 40-41 | Added on Friday, December 18, 2026 3:35:10 PM',
        'x'
      )
    );
    expect(en.highlights[0]).toMatchObject({ page: '3', location: '40' });
    expect(en.highlights[0].createdDate).toEqual(new Date(2026, 11, 18, 15, 35, 10));
  });

  it('accepts a mix of My Clippings and HTML files, merging the same book', () => {
    const html = `<div class="bookTitle">Livro</div><div class="authors">Nick Bostrom</div>
      <div class="noteHeading">Destaque(<span class="annotation_blue">Azul</span>) - Posição 1.300</div>
      <div class="noteText">do app</div>`;
    const books = parseBooks(
      [
        clip('Livro (Bostrom, Nick)', `Seu destaque ou posição 2 | ${DATE}`, 'do kindle'),
        html,
      ].join(FILE_SEPARATOR)
    );
    expect(books).toHaveLength(1);
    expect(books[0].highlights.map((x) => [x.text, x.location])).toEqual([
      ['do kindle', '2'],
      ['do app', '1300'],
    ]);
  });
});

describe('importing into the vault', () => {
  const FILE = clip(
    'Superinteligência (Bostrom, Nick)',
    `Seu destaque ou posição 218 | ${DATE}`,
    'Dentro do seu crânio'
  );

  it('creates a complete note', async () => {
    const { sync, read } = createVault();
    await run(sync, FILE);

    expect(readFrontmatter(read('Superinteligência.md'))).toMatchObject({
      livro: 'Superinteligência',
      autor: '[[Nick Bostrom]]',
      asin: 'B07C82TMMD',
      pages: 512,
    });
    expect(read('Superinteligência.md')).toContain('18/12/2026 - [posição 218](kindle://');
    expect((Notice as unknown as { messages: string[] }).messages.pop()).toContain(
      '1 book, 1 new highlight'
    );
  });

  it('repairs and completes an old note, once, keeping what the user wrote', async () => {
    const old = `---
up:
  - - livros.base
autor:
  - - Nick Bostrom
asin: null
pages:
nota: 9
kindle-bookId: '1'
kindle-title: Superinteligência
kindle-author: Nick Bostrom
---
# Destaques
Dentro do seu crânio ^ref-1
***
# Log
meu texto
`;
    const { sync, read, modify, files } = createVault({ 'Superinteligência.md': old });
    await run(sync, FILE);

    const note = read('Superinteligência.md');
    expect(files).toHaveLength(1);
    expect(readFrontmatter(note)).toMatchObject({
      up: '[[livros.base]]',
      autor: '[[Nick Bostrom]]',
      asin: 'B07C82TMMD',
      pages: 512,
      nota: 9,
      'kindle-bookId': '1',
      'kindle-highlightsCount': 1,
    });
    expect(note).toMatch(/\*\*\*\n# Log\nmeu texto\n$/);
    expect(note.match(/crânio/g)).toHaveLength(1);

    modify.mockClear();
    amazon.mockClear();
    await run(sync, FILE);
    expect(modify).not.toHaveBeenCalled();
    expect(amazon).not.toHaveBeenCalled();
  });

  it('gives up on Amazon after repeated failures but still writes every book', async () => {
    jest.useFakeTimers({ doNotFake: ['Date'] } as never);
    amazon.mockResolvedValue({ status: 200, text: 'captchacharacters' });
    const { sync, files } = createVault();
    const titles = ['Um', 'Dois', 'Tres', 'Quatro', 'Cinco'];
    const done = run(
      sync,
      titles
        .map((t) => clip(`${t} (Autor)`, `Seu destaque ou posição 1 | ${DATE}`, t))
        .join('')
    );
    await (jest as unknown as AsyncTimers).advanceTimersByTimeAsync(20000);
    await done;
    jest.useRealTimers();

    expect(files).toHaveLength(5);
    expect(amazon).toHaveBeenCalledTimes(3);
  });

  it('says so when the file has no highlights', async () => {
    const { sync, files } = createVault();
    await run(sync, 'qualquer coisa');
    expect(files).toHaveLength(0);
  });
});

describe('updating a note', () => {
  const book = { id: '5', title: 'Livro', author: 'Autor' };
  const setup = async (first: Highlight[]) => {
    settingsStore.actions.setDownloadBookMetadata(false);
    const vault = createVault();
    await vault.sync.syncBook(book, first);
    return vault;
  };
  afterEach(() => settingsStore.actions.setDownloadBookMetadata(true));

  it('adds new highlights before "# Log", in reading order', async () => {
    const { sync, read } = await setup([h('1', 'primeiro', '1'), h('3', 'terceiro', '3')]);
    const all = ['primeiro', 'segundo', 'terceiro', 'quarto', 'quinto'];
    await sync.syncBook(
      book,
      all.map((t, i) => h(String(i + 1), t, String(i + 1)))
    );

    const note = read('Livro.md');
    const order = [...all, '# Log'].map((t) => note.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(note).toContain('[página 5]()\n***\n\n# Log');
    expect(readFrontmatter(note).ultima_pagina).toBe(5);
  });

  it('respects a note the user reorganized', async () => {
    const { sync, files, read } = await setup([h('1', 'primeiro', '1')]);
    files[0].content = files[0].content.replace('[página 1]()\n***', 'comentário meu');
    await sync.syncBook(book, [h('1', 'primeiro', '1'), h('2', 'segundo', '2')]);
    expect(read('Livro.md')).toMatch(/primeiro \^ref-1\n\ncomentário meu\nsegundo \^ref-2/);
  });

  it('does not lose a highlight whose id collides with another', async () => {
    const { sync, read } = await setup([h('77', 'um trecho qualquer')]);
    const both = [h('77', 'um trecho qualquer'), h('77', 'trecho totalmente diferente')];
    expect(await sync.syncBook(book, both)).toBe(1);
    expect(await sync.syncBook(book, both)).toBe(0);
    expect(read('Livro.md')).toContain('trecho totalmente diferente');
  });

  it('does not repeat a highlight that another source spells a little differently', async () => {
    const { sync } = await setup([h('1', 'Dentro do seu “crânio”, se encontra')]);
    expect(await sync.syncBook(book, [h('2', 'Dentro do seu "crânio",  se encontra ')])).toBe(
      0
    );
  });

  it('keeps the highlight count and last page when a file has fewer highlights', async () => {
    const { sync, read } = await setup([h('1', 'primeiro', '10'), h('2', 'segundo', '90')]);
    await sync.syncBook(book, [h('1', 'primeiro', '10')]);
    expect(readFrontmatter(read('Livro.md'))).toMatchObject({
      'kindle-highlightsCount': 2,
      ultima_pagina: 90,
    });
  });

  it('does not mix up two unrelated books that share an id', async () => {
    const { sync, files } = await setup([h('1', 'x')]);
    await sync.syncBook({ id: '5', title: 'Outra obra', author: 'Fulana' }, [h('1', 'y')]);
    expect(files.map((f) => f.path)).toEqual(['Livro.md', 'Outra obra.md']);
  });

  it('writes valid properties for a title with ": " and quotes', async () => {
    settingsStore.actions.setDownloadBookMetadata(false);
    const { sync, files } = createVault();
    await sync.syncBook({ id: '9', title: 'Guerra: arte: o "livro"', author: 'A "B" C' }, [
      h('1', 'x'),
    ]);
    expect(readFrontmatter(files[0].content)).toMatchObject({
      livro: 'Guerra: arte',
      autor: '[[A "B" C]]',
    });
  });
});

describe('a property the user added to the note but not to the template', () => {
  const note = (asin: string) => `---
up: "[[livros.base]]"
livro: "1984"
pages:
editora:
nota:
kindle-bookId: '204'
kindle-title: '1984'
kindle-author: George Orwell
${asin}---
# Destaques
Guerra é paz ^ref-1
`;
  const custom = '---\nlivro: {{title}}\nup: [[livros.base]]\n---\n{{highlights}}';

  it('is filled when the book is synced, even without new highlights', async () => {
    settingsStore.actions.setFileTemplate(custom);
    const { sync, read } = createVault({ '1984.md': note('kindle-asin: B009XE662U\n') });
    const book = { id: '204', title: '1984', author: 'George Orwell', asin: 'B009XE662U' };
    expect(await sync.syncBook(book, [h('1', 'Guerra é paz')])).toBe(0);
    expect(readFrontmatter(read('1984.md'))).toMatchObject({
      livro: '1984',
      pages: 512,
      editora: 'Darkside Books',
      nota: null,
    });
  });

  it('is filled by the command, with no sync', async () => {
    const { fileManager, read, modify } = createVault({
      '1984.md': note('kindle-asin: B009XE662U\n'),
    });
    const result = await completeNotes(fileManager, kindleNotes(fileManager));
    expect(result).toEqual({ checked: 1, filled: 1, incomplete: [], failed: [] });
    expect(readFrontmatter(read('1984.md')).pages).toBe(512);

    modify.mockClear();
    await completeNotes(fileManager, kindleNotes(fileManager));
    expect(modify).not.toHaveBeenCalled();
  });

  it('reports notes Amazon has no data for, or that could not be reached', async () => {
    const { fileManager } = createVault({ '1984.md': note('kindle-asin: B009XE662U\n') });
    amazon.mockResolvedValueOnce({ status: 200, text: '<html></html>' });
    expect((await completeNotes(fileManager, kindleNotes(fileManager))).incomplete).toEqual([
      '1984',
    ]);
    amazon.mockResolvedValueOnce({ status: 503, text: '' });
    expect((await completeNotes(fileManager, kindleNotes(fileManager))).failed).toEqual([
      '1984',
    ]);
  });
});

describe('a book note this plugin did not create', () => {
  // the user's own note, imported from Google Books
  const note = `---
tags: [livros]
title: "1984"
autor: "[[George Orwell]]"
isbn: 9788580864458
nota: 4
up:
  - "[[livros.base]]"
pages:
---

# 1984
`;
  const result = (asin: string, title: string) =>
    `<div data-component-type="s-search-result" data-asin="${asin}"><h2>${title}</h2>George Orwell</div>`;

  const vaultWith = (content: string) => {
    settingsStore.actions.setHighlightsFolder('Listas/Livros');
    return createVault({ 'Listas/Livros/1984.md': content, 'Outra/nota.md': note });
  };
  const complete = async (vault: ReturnType<typeof createVault>) => {
    vault.files.forEach((f) => (f.basename = f.path.split('/').pop().replace('.md', '')));
    return completeNotes(vault.fileManager, vault.fileManager.getOtherNotes());
  };
  afterEach(() => settingsStore.actions.setHighlightsFolder('/'));

  it('gets pages by ISBN, and nothing else in the note or vault changes', async () => {
    amazon.mockImplementation(({ url }: { url: string }) =>
      Promise.resolve({
        status: 200,
        text: url.includes('/s?k=9788580864458')
          ? result('B009XE662U', '1984')
          : url.endsWith('/dp/B009XE662U')
          ? PRODUCT
          : '',
      })
    );
    const vault = vaultWith(note);
    expect(await complete(vault)).toMatchObject({ checked: 1, filled: 1, incomplete: [] });
    expect(vault.read('Listas/Livros/1984.md')).toBe(note.replace('pages:', 'pages: 512'));
    expect(vault.read('Outra/nota.md')).toBe(note);
  });

  it('falls back to the printed edition', async () => {
    jest.useFakeTimers({ doNotFake: ['Date'] } as never);
    amazon.mockImplementation(({ url }: { url: string }) =>
      Promise.resolve({
        status: 200,
        text: url.includes('i=stripbooks')
          ? result('8535914846', '1984')
          : url.includes('/dp/8535914846')
          ? '<div id="rpi-attribute-book_details-fiona_pages"><i class="rpi-attribute-value">416 páginas</i></div>'
          : '',
      })
    );
    const vault = vaultWith(note.replace('isbn: 9788580864458', 'isbn:'));
    const done = complete(vault);
    await (jest as unknown as AsyncTimers).advanceTimersByTimeAsync(5000);
    await done;
    jest.useRealTimers();
    expect(readFrontmatter(vault.read('Listas/Livros/1984.md'))).toMatchObject({ pages: 416 });
  });
});

describe('highlights of a book the user already has a note for', () => {
  // the real note and Kindle export that ended up as two notes
  const NOTE = `---
up:
  - "[[Livros.base]]"
title: "The Beginning of Infinity: Explanations That Transform the World"
autor: "[[David Deutsch]]"
nota:
pages: 487
page:
status: ler
---

![[Livros.base#Capa]]

# Comentários

# Destaques

# Log

Recomendou ouvir o audiobook

21/11/2026
***
`;
  const PATH = 'Listas/Livros/The Beginning of Infinity.md';
  const exported = (items: [string, number][]) =>
    `<div class="bookTitle">The Beginning of Infinity</div><div class="authors">David Deutsch</div>${items
      .map(
        ([text, at]) =>
          `<div class="noteHeading">Destaque(<span class="annotation_yellow">Amarelo</span>) - 1. Page 9 of Explanations > Posição ${at}</div><div class="noteText">${text}</div>`
      )
      .join('')}`;
  const vaultWith = (path: string, content: string) => {
    settingsStore.actions.setHighlightsFolder('Listas/Livros');
    const vault = createVault({ [path]: content });
    vault.files[0].basename = path.split('/').pop().replace('.md', '');
    return vault;
  };
  beforeEach(() => settingsStore.actions.setDownloadBookMetadata(false));
  afterEach(() => {
    settingsStore.actions.setHighlightsFolder('/');
    settingsStore.actions.setDownloadBookMetadata(true);
  });

  it('go under "# Destaques" of that note, and later ones follow', async () => {
    const vault = vaultWith(PATH, NOTE);
    await run(vault.sync, exported([['No man ever steps in the same river twice', 176]]));

    expect(vault.files).toHaveLength(1);
    const first = vault.read(PATH);
    expect(first).toMatch(
      /# Destaques\n\nNo man ever steps in the same river twice \^ref-\d+\n\n\[posição 176\]\(\)\n\*\*\*\n\n# Log\n\nRecomendou/
    );
    expect(readFrontmatter(first)).toMatchObject({
      up: ['[[Livros.base]]'],
      title: 'The Beginning of Infinity: Explanations That Transform the World',
      pages: 487,
      status: 'ler',
      'kindle-title': 'The Beginning of Infinity',
    });

    await run(
      vault.sync,
      exported([
        ['No man ever steps in the same river twice', 176],
        ['Problems are soluble, problems are inevitable', 300],
      ])
    );
    const second = vault.read(PATH);
    expect(vault.files).toHaveLength(1);
    expect(second.match(/same river/g)).toHaveLength(1);
    expect(second.indexOf('Problems are')).toBeGreaterThan(second.indexOf('same river'));
    expect(second.indexOf('Problems are')).toBeLessThan(second.indexOf('# Log'));
  });

  it('are not repeated when the user had typed them', async () => {
    const typed = NOTE.replace(
      '# Destaques\n',
      '# Destaques\n\n- No man ever steps in the same river twice.\n'
    );
    const vault = vaultWith(PATH, typed);
    await run(
      vault.sync,
      exported([
        ['No man ever steps in the same river twice', 176],
        ['Something new', 200],
      ])
    );
    expect(vault.read(PATH).match(/same river/g)).toHaveLength(1);
    expect(vault.read(PATH)).toContain('twice.\n\nSomething new ^ref-');
  });

  it('get their own note when the author is someone else', async () => {
    const vault = vaultWith(PATH, NOTE.replace('David Deutsch', 'Outra Pessoa'));
    await run(vault.sync, exported([['texto', 1]]));
    expect(vault.files).toHaveLength(2);
    expect(vault.read(PATH)).not.toContain('texto');
  });
});

describe("fixed values of the user's template", () => {
  // the user's real template: "status: lendo" is meant for new notes only
  const TEMPLATE = `---
up: [[livros.base]]
livro: {{title}}
asin: {{asin}}
tipo: [Kindle]
pages: {% if pages %}{{ pages|int }}{% endif %}
status:  lendo
---
{{highlights}}`;
  const FINISHED = `---
livro: Livro
asin:
tipo:
pages:
status:
kindle-bookId: '5'
kindle-title: Livro
kindle-author: Autor
---
um ^ref-1
`;
  const book = { id: '5', title: 'Livro', author: 'Autor', asin: 'B07C82TMMD' };

  it('never fill what is empty in an existing note, but the book data does', async () => {
    settingsStore.actions.setFileTemplate(TEMPLATE);
    const { sync, read } = createVault({ 'Livro.md': FINISHED });
    await sync.syncBook(book, [h('1', 'um'), h('2', 'dois')]);
    expect(read('Livro.md')).toContain('dois');
    expect(readFrontmatter(read('Livro.md'))).toMatchObject({
      status: null,
      tipo: null,
      asin: 'B07C82TMMD',
      pages: 512,
    });
  });

  it('can be cleared from the notes that got them', async () => {
    const wrong = FINISHED.replace('status:', 'status:  lendo');
    const { files, fileManager, read } = createVault({
      'Livro.md': wrong,
      'Lendo.md': FINISHED.replace('status:', 'status:\n  - lendo'),
      'Ler.md': FINISHED.replace('status:', 'status: ler'),
      'Fim.md': FINISHED,
    });
    files.forEach((file) => (file.stat = { mtime: 0, ctime: 0, size: 0 }));
    const found = await findFilledStatus(fileManager, files);
    expect(found.map((f) => f.path)).toEqual(['Livro.md']);
    expect(await clearStatusOf(fileManager, files)).toBe(1);
    expect(read('Livro.md')).toBe(FINISHED);
    expect(read('Lendo.md')).toContain('  - lendo');
  });
});
