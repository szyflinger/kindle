import type { Root } from 'cheerio';
import { get } from 'svelte/store';

import { currentAmazonRegion } from '~/amazonRegion';
import { settingsStore } from '~/store';
import { shortenTitle } from '~/utils';

import { loadRemoteDom } from './loadRemoteDom';

export type AmazonBookMatch = { asin: string; imageUrl?: string; url: string };

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

type Store = 'digital-text' | 'stripbooks';

/** Kindle ebooks have ASINs starting with B0; printed books use their ISBN-10 */
const ASIN: Record<Store, RegExp> = {
  'digital-text': /^B0[A-Z0-9]{8}$/,
  stripbooks: /^\d{9}[\dX]$/,
};

/** Picks the edition that matches the book title (and author, when known) */
export const pickSearchResult = (
  $: Root,
  title: string,
  author: string | undefined,
  hostname: string,
  store: Store = 'digital-text'
): AmazonBookMatch | undefined => {
  const wanted = normalize(shortenTitle(title));
  const authorKey = normalize((author ?? '').split(/[ ,]+/).filter(Boolean).pop() ?? '');

  const results = $('div[data-component-type="s-search-result"][data-asin]').toArray();

  for (const el of results) {
    const item = $(el);
    const asin = item.attr('data-asin') ?? '';
    const resultTitle = normalize(item.find('h2').first().text());

    if (!ASIN[store].test(asin) || !resultTitle) {
      continue;
    }

    const titleMatches = resultTitle === wanted || resultTitle.startsWith(`${wanted} `);
    const authorMatches = !authorKey || normalize(item.text()).includes(authorKey);

    if (titleMatches && authorMatches) {
      const image = item.find('img.s-image').first().attr('src');
      return { asin, imageUrl: image, url: `https://${hostname}/dp/${asin}` };
    }
  }

  return undefined;
};

const search = async (
  query: string,
  title: string,
  author: string | undefined,
  store: Store
): Promise<AmazonBookMatch | undefined> => {
  const { hostname } = currentAmazonRegion();
  const url = `https://${hostname}/s?k=${encodeURIComponent(query)}&i=${store}`;

  const { dom } = await loadRemoteDom(url, 0, { log: false, anonymous: true });
  return pickSearchResult(dom, title, author, hostname, store);
};

export const findBookOnAmazon = async (
  title: string,
  author?: string
): Promise<AmazonBookMatch | undefined> =>
  search(`${shortenTitle(title)} ${author ?? ''}`.trim(), title, author, 'digital-text');

/**
 * Finds the edition of a book the user catalogued by hand: by ISBN when there is one (that is
 * the exact edition), then the Kindle edition by title, then the printed one.
 */
export const findAnyEdition = async (
  title: string,
  author: string | undefined,
  isbn: string | undefined,
  pause: () => Promise<void>
): Promise<AmazonBookMatch | undefined> => {
  const byTitle = `${shortenTitle(title)} ${author ?? ''}`.trim();
  const attempts: [string, Store][] = [
    ...(isbn
      ? ([
          [isbn, 'digital-text'],
          [isbn, 'stripbooks'],
        ] as [string, Store][])
      : []),
    [byTitle, 'digital-text'],
    [byTitle, 'stripbooks'],
  ];

  for (const [query, store] of attempts) {
    const match = await search(query, title, author, store);
    if (match) {
      return match;
    }
    await pause();
  }

  return undefined;
};

export const amazonLookupEnabled = (): boolean => get(settingsStore).downloadBookMetadata;
