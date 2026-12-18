import cheerio from 'cheerio';

import { pickSearchResult } from './findBookOnAmazon';

// Markup from a real amazon.com.br Kindle search (trimmed)
const result = (asin: string, title: string, by: string) => `
<div role="listitem" data-asin="${asin}" data-component-type="s-search-result">
  <img class="s-image" src="https://m.media-amazon.com/images/I/${asin}._AC_UY218_.jpg">
  <h2 aria-label="${title}"><span>${title}</span></h2><span>de ${by}</span>
</div>`;

const page = cheerio.load(
  result('B0796XM4J5', 'Superinteligência 2: outro livro', 'Outra Pessoa') +
    result('B07C82TMMD', 'Superinteligência: Caminhos, perigos, estratégias', 'Nick Bostrom') +
    result('8575226118', 'Superinteligência (capa comum)', 'Nick Bostrom')
);

describe('pickSearchResult', () => {
  it('matches title (ignoring subtitle/accents) and author, Kindle ASIN only', () => {
    expect(
      pickSearchResult(page, 'Superinteligência', 'Nick Bostrom', 'amazon.com.br')
    ).toEqual({
      asin: 'B07C82TMMD',
      imageUrl: 'https://m.media-amazon.com/images/I/B07C82TMMD._AC_UY218_.jpg',
      url: 'https://amazon.com.br/dp/B07C82TMMD',
    });
  });

  it('returns undefined when nothing matches', () => {
    expect(
      pickSearchResult(page, 'Outro título', 'Nick Bostrom', 'amazon.com.br')
    ).toBeUndefined();
  });
});
