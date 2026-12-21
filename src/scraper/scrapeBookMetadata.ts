import type { Root } from 'cheerio';

import { currentAmazonRegion } from '~/amazonRegion';
import type { Book, BookMetadata } from '~/models';

import { loadRemoteDom } from './loadRemoteDom';

type AmazonDetailsList = {
  [key: string]: string;
};

type PopoverData = {
  inlineContent: string;
};

/** Value from the product page's "book details" carousel (same ids in every store/language) */
const parseCarouselValue = ($: Root, name: string): string | undefined =>
  $(`#rpi-attribute-book_details-${name} .rpi-attribute-value`)
    .first()
    .text()
    .replace(/\s+/g, ' ')
    .trim() || undefined;

/** Page count, e.g. "334 páginas" or "334 pages" */
export const parseEbookPages = ($: Root): string | undefined => {
  // fiona_pages is the printed edition
  const text = parseCarouselValue($, 'ebook_pages') ?? parseCarouselValue($, 'fiona_pages');
  return /\d/.test(text ?? '') ? text : undefined;
};

const parseDetailsList = ($: Root): Omit<BookMetadata, 'authorUrl'> => {
  const detailsListEl = $(
    '#detailBullets_feature_div .detail-bullet-list:first-child li span.a-list-item'
  ).toArray();

  const result: AmazonDetailsList = detailsListEl.reduce((accumulator, currentEl) => {
    const key = $('span:first-child', currentEl)
      .text()
      .replace(/[\n\r]+/g, '')
      .replace(':', '')
      .replace(/[^\w\s]/gi, '') // Strip all chars except alpha numeric and spaces
      .trim();

    const value = $('span:nth-child(2)', currentEl).text().trim();

    return { ...accumulator, [key]: value };
  }, {});

  return {
    isbn: result['Page numbers source ISBN'] ?? result['ISBN13'] ?? result['ISBN10'],
    pages: result['Print length'] ?? parseEbookPages($),
    publicationDate: result['Publication date'] ?? parseCarouselValue($, 'publication_date'),
    publisher: result['Publisher'] ?? parseCarouselValue($, 'publisher'),
  };
};

const parseIsbn = ($: Root): string | null => {
  // Attempt 1 - Try and fetch isbn from product information popover
  const popoverData = $(
    '#rich_product_information ol.a-carousel span[data-action=a-popover]'
  ).data('a-popover') as PopoverData;

  const isbnMatch = /\bISBN\s(\w+)/.exec(popoverData?.inlineContent ?? '');

  if (isbnMatch) {
    return isbnMatch[1];
  }

  // Attempt 2 - Look for ISBN feature on page
  const isbnFeature = $('#printEditionIsbn_feature_div .a-row:first-child span:nth-child(2)')
    ?.text()
    .trim();

  return isbnFeature;
};

const parseAuthorUrl = ($: Root): string | null => {
  const region = currentAmazonRegion();
  const domainURL = `https://${region.hostname}`;
  const href = $('a.a-size-base.a-link-normal.a-text-normal').attr('href');
  return href ? new URL(href, domainURL).href : domainURL;
};

export const parseBookMetadata = ($: Root): BookMetadata => {
  const metadata = parseDetailsList($);

  return {
    ...metadata,
    ...(metadata.isbn === undefined ? { isbn: parseIsbn($) } : {}),
    authorUrl: parseAuthorUrl($),
  };
};

const scrapeBookMetadata = async (book: Book): Promise<BookMetadata> => {
  const region = currentAmazonRegion();
  const domainURL = `https://${region.hostname}`;
  // Prefer the store the book actually came from (e.g. the bookmarklet's host)
  const url = book.url ?? `${domainURL}/dp/${book.asin}`;
  const { dom } = await loadRemoteDom(url, 1000, { log: false, anonymous: true });

  return parseBookMetadata(dom);
};

export default scrapeBookMetadata;
