import type { BookHighlight } from '~/models';
import { DefaultFileNameTemplate, getRenderers } from '~/rendering';

const entry: BookHighlight = {
  book: {
    id: '1',
    title: 'Hábitos Atômicos',
    author: 'James Clear',
    asin: 'B1',
    url: 'https://amazon.com.br/dp/B1',
    imageUrl: 'https://x/a.jpg',
  },
  highlights: [
    { id: 'a', text: 'Primeira', page: '12', location: '120' },
    {
      id: 'b',
      text: 'Segunda',
      page: '40',
      location: '300',
      note: 'minha nota',
      createdDate: new Date(2021, 9, 24),
    },
  ],
};

describe('pages and last highlighted page', () => {
  const { fileRenderer } = getRenderers();

  it('fills paginas (number) and ultima_pagina', () => {
    const out = fileRenderer.render({ ...entry, metadata: { pages: '334 páginas' } });
    expect(out).toContain('paginas: 334\n');
    expect(out).toContain('ultima_pagina: 40\n');
  });

  it('leaves them empty when unknown', () => {
    const out = fileRenderer.render({
      book: entry.book,
      highlights: [{ id: 'z', text: 'x' }],
    });
    expect(out).toContain('paginas: \n');
    expect(out).toContain('ultima_pagina: \n');
  });
});

describe('default templates', () => {
  const { fileRenderer, fileNameRenderer } = getRenderers();

  it('file name is just the title', () => {
    expect(DefaultFileNameTemplate).toBe('{{title}}');
    expect(fileNameRenderer.render(entry.book, {})).toBe('Hábitos Atômicos.md');
  });

  it('renders the frontmatter and sections requested', () => {
    const out = fileRenderer.render(entry);
    expect(out).toContain(
      'tags: livros\nlivro: Hábitos Atômicos\nautor: "[[James Clear]]"\nasin: B1\ncover: https://x/a.jpg'
    );
    expect(out).toContain('kindle: kindle://book?action=open&asin=B1');
    expect(out).toContain('tipo: [Kindle]');
    expect(out).toContain('![[Livros.base#Capa]]\n\n# Destaques');
    expect(out).toMatch(/# Log\s*$/);
  });

  it('renders highlights with Brazilian date, page link and note', () => {
    const out = fileRenderer.render(entry);
    expect(out).toContain('Primeira');
    expect(out).toMatch(
      / - \[página 12\]\(kindle:\/\/book\?action=open&asin=B1&location=120\)/
    );
    expect(out).toContain('24/10/2021 - [página 40]');
    expect(out).toContain('minha nota');
    expect(out).toContain('***');
  });

  it('shows no date (instead of today) when the highlight has none', () => {
    const out = fileRenderer.render(entry);
    expect(out).not.toContain(`${new Date().getFullYear()}`.padStart(4, '0') + '\n');
    expect(out).toMatch(/\n - \[página 12\]/);
  });
});
