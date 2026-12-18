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

/** Picks the Kindle edition that matches the book title (and author, when known) */
export const pickSearchResult = (
  $: Root,
  title: string,
  author: string | undefined,
  hostname: string
): AmazonBookMatch | undefined => {
  const wanted = normalize(shortenTitle(title));
  const authorKey = normalize((author ?? '').split(/[ ,]+/).filter(Boolean).pop() ?? '');

  const results = $('div[data-component-type="s-search-result"][data-asin]').toArray();

  for (const el of results) {
    const item = $(el);
    const asin = item.attr('data-asin') ?? '';
    const resultTitle = normalize(item.find('h2').first().text());

    // Kindle ebooks have ASINs starting with B0 (paper books use ISBN-10)
    if (!/^B0[A-Z0-9]{8}$/.test(asin) || !resultTitle) {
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

export const findBookOnAmazon = async (
  title: string,
  author?: string
): Promise<AmazonBookMatch | undefined> => {
  const region = currentAmazonRegion();
  const query = encodeURIComponent(`${shortenTitle(title)} ${author ?? ''}`.trim());
  const url = `https://${region.hostname}/s?k=${query}&i=digital-text`;

  const { dom } = await loadRemoteDom(url, 0, { log: false, anonymous: true });
  return pickSearchResult(dom, title, author, region.hostname);
};

export const amazonLookupEnabled = (): boolean => get(settingsStore).downloadBookMetadata;
