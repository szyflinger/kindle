import cheerio from 'cheerio';

import { parseBookMetadata, parseEbookPages } from './scrapeBookMetadata';

// Markup taken from a real amazon.com.br Kindle edition page (book details carousel)
const html = (value: string) => `
<div id="rpi-attribute-book_details-ebook_pages" class="a-section rpi-attribute-content">
  <div class="a-section a-spacing-small a-text-center rpi-attribute-label"><span>Número de páginas</span></div>
  <div class="a-section a-spacing-none a-text-center rpi-attribute-value">
    <span class="a-declarative" data-action="a-popover">
      <a class="a-popover-trigger a-declarative"><span class="a-size-base">${value}</span></a>
    </span>
  </div>
</div>`;

describe('ebook page count', () => {
  it('reads "334 páginas" from the book details carousel', () => {
    expect(parseEbookPages(cheerio.load(html('334 páginas')))).toBe('334 páginas');
  });

  it('works in English and ignores pages without a number', () => {
    expect(parseEbookPages(cheerio.load(html('320 pages')))).toBe('320 pages');
    expect(parseEbookPages(cheerio.load(html('n/d')))).toBeUndefined();
    expect(parseEbookPages(cheerio.load('<div></div>'))).toBeUndefined();
  });

  it('is exposed as metadata.pages', () => {
    expect(parseBookMetadata(cheerio.load(html('334 páginas'))).pages).toBe('334 páginas');
  });
});
