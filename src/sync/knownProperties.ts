import type { Book, BookMetadata } from '~/models';

type Source = (book: Book, metadata: BookMetadata | undefined) => string | number | undefined;

const pages: Source = (_book, metadata) =>
  Number(/\d+/.exec((metadata?.pages ?? '').replace(/(\d)[.,](\d{3})/g, '$1$2'))?.[0]) ||
  undefined;
const publisher: Source = (_book, metadata) => metadata?.publisher;
const cover: Source = (book) => book.imageUrl;

/** Properties the plugin can fill by name, even when the user's template does not mention them */
const SOURCES: Record<string, Source> = {
  pages,
  paginas: pages,
  páginas: pages,
  publisher,
  editora: publisher,
  isbn: (_book, metadata) => metadata?.isbn?.replace(/-/g, ''),
  asin: (book) => book.asin,
  url: (book) => book.url,
  cover,
  capa: cover,
};

const FROM_PRODUCT_PAGE = ['pages', 'paginas', 'páginas', 'publisher', 'editora', 'isbn'];

/** Worth a trip to Amazon on its own. Many books have no ISBN there, so it only comes along */
export const isWantedProperty = (key: string): boolean =>
  isKnownProperty(key) && normalize(key) !== 'isbn';

const normalize = (key: string): string => key.normalize('NFC').trim().toLowerCase();

export const isKnownProperty = (key: string): boolean => normalize(key) in SOURCES;

export const needsProductPage = (key: string): boolean =>
  FROM_PRODUCT_PAGE.includes(normalize(key));

/** Frontmatter with a value for each of the given properties the plugin knows */
export const renderKnownProperties = (
  keys: string[],
  book: Book,
  metadata: BookMetadata | undefined
): string => {
  const lines = keys
    .filter(isKnownProperty)
    .map((key) => ({ key, value: SOURCES[normalize(key)](book, metadata) }))
    .filter(({ value }) => value !== undefined && value !== '')
    .map(({ key, value }) => `${key}: ${JSON.stringify(value)}`);

  return `---\n${lines.join('\n')}\n---\n`;
};
