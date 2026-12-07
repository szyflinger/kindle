/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from 'fs';
import { JSDOM } from 'jsdom';
import path from 'path';

import {
  book1Page1Html,
  book1Page2Html,
  book2Page1Html,
  libraryHtml,
} from './__fixtures__/notebook';
import { isBookmarkletPayload, parsePayload } from './sync/syncClipboard/parsePayload';
import { BOOKMARKLET_URL } from './bookmarklet.generated';

const source = fs.readFileSync(
  path.join(__dirname, '../bookmarklet/kindle-export.js'),
  'utf8'
);

const runBookmarklet = async (code: string, pathname = '/notebook') => {
  const dom = new JSDOM(`<body>${libraryHtml}</body>`, {
    url: `https://ler.amazon.com.br${pathname}`,
    runScripts: 'outside-only',
  });

  const requested: string[] = [];
  (dom.window as any).fetch = (url: string) => {
    requested.push(url);
    const html = url.includes('asin=B000000001')
      ? url.includes('token=TOKEN2')
        ? book1Page2Html
        : book1Page1Html
      : book2Page1Html;
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(html) });
  };

  dom.window.eval(code);

  const area = () => dom.window.document.querySelector('textarea');
  for (let i = 0; i < 50 && !area().value; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  return { dom, requested, output: area().value };
};

describe('Safari bookmarklet', () => {
  it('exports library + paginated highlights as JSON', async () => {
    const { requested, output } = await runBookmarklet(source);
    const payload = JSON.parse(output);

    expect(payload.v).toBe(1);
    expect(payload.host).toBe('ler.amazon.com.br');
    expect(payload.books).toHaveLength(2);

    const [habits, deepWork] = payload.books;
    expect(habits).toMatchObject({
      asin: 'B000000001',
      title: 'Hábitos Atômicos',
      author: 'Por: James Clear',
      lastAnnotatedDate: 'domingo 24 de outubro de 2021',
    });
    expect(habits.highlights.map((h: { text: string }) => h.text)).toEqual([
      'Primeira',
      'Segunda',
      'Terceira',
    ]);
    expect(habits.highlights[0]).toMatchObject({
      color: 'yellow',
      location: '120',
      page: '12',
    });
    expect(habits.highlights[1].note).toBe('linha 1\nlinha 2');
    expect(deepWork.highlights).toHaveLength(1);

    // follows the next-page token exactly once
    expect(requested.filter((u) => u.includes('asin=B000000001'))).toHaveLength(2);
    expect(requested[1]).toContain('contentLimitState=LIMIT&token=TOKEN2');
  });

  it('refuses to run outside the notebook page', () => {
    const dom = new JSDOM('<body></body>', {
      url: 'https://ler.amazon.com.br/kindle-library',
      runScripts: 'outside-only',
    });
    dom.window.eval(source);
    expect(dom.window.document.body.textContent).toContain('Open your Kindle notebook page');
  });

  it('shipped javascript: URL is the same code and runs', async () => {
    expect(BOOKMARKLET_URL.startsWith('javascript:')).toBe(true);
    const { output } = await runBookmarklet(
      decodeURIComponent(BOOKMARKLET_URL.slice('javascript:'.length))
    );
    expect(JSON.parse(output).books).toHaveLength(2);
  });

  it('plugin parses the bookmarklet payload into books and highlights', async () => {
    const { output } = await runBookmarklet(source);
    expect(isBookmarkletPayload(output)).toBe(true);
    expect(isBookmarkletPayload('hello')).toBe(false);

    const [habits, deepWork] = parsePayload(output);
    expect(habits.book).toMatchObject({
      title: 'Hábitos Atômicos',
      author: 'James Clear',
      asin: 'B000000001',
      url: 'https://amazon.com.br/dp/B000000001',
      imageUrl: 'https://m.media-amazon.com/images/I/aaa._SX1024.jpg',
      lastAnnotatedDate: new Date(2021, 9, 24),
    });
    expect(habits.highlights).toHaveLength(3);
    expect(habits.highlights[0]).toMatchObject({
      text: 'Primeira',
      color: 'yellow',
      page: '12',
    });
    expect(deepWork.book.author).toBe('Cal Newport');
  });
});

describe('payload with two editions of the same title', () => {
  it('merges them into one book without repeating highlights', () => {
    const edition = (asin: string, texts: string[]) => ({
      asin,
      title: 'Inferno',
      author: 'Por: Dan Brown',
      highlights: texts.map((text) => ({ text })),
    });
    const payload = JSON.stringify({
      v: 1,
      host: 'read.amazon.com',
      books: [edition('A1', ['um', 'dois']), edition('A2', ['dois', 'três'])],
    });

    const books = parsePayload(payload);
    expect(books).toHaveLength(1);
    expect(books[0].highlights.map((h) => h.text)).toEqual(['um', 'dois', 'três']);
  });
});
