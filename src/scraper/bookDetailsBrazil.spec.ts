import cheerio from 'cheerio';

import { parseBookMetadata } from './scrapeBookMetadata';

// Trimmed from a real amazon.com.br Kindle page
const attribute = (name: string, value: string) =>
  `<div id="rpi-attribute-book_details-${name}"><div class="rpi-attribute-value"><span>${value}</span></div></div>`;

const bullet = (label: string, value: string) =>
  `<li><span class="a-list-item"> <span class="a-text-bold">${label}
      \u200f
      :
      \u200e
    </span> <span>${value}</span> </span></li>`;

it('reads publisher, date, pages and ISBN from a Portuguese product page', () => {
  const $ = cheerio.load(`
    ${attribute('ebook_pages', '512 páginas')}
    ${attribute('publisher', 'Darkside Books')}
    ${attribute('publication_date', '30 abril 2018')}
    <div id="detailBullets_feature_div"><ul class="detail-bullet-list">
      ${bullet('ASIN', 'B07C82TMMD')}
      ${bullet('ISBN-13', '978-8594540829')}
    </ul></div>`);

  expect(parseBookMetadata($)).toMatchObject({
    pages: '512 páginas',
    publisher: 'Darkside Books',
    publicationDate: '30 abril 2018',
    isbn: '978-8594540829',
  });
});
