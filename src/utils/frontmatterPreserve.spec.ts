import { mergeFrontmatter } from './frontmatter';

describe('mergeFrontmatter', () => {
  const note = `---
up: [[livros.base]]
tags: livros
autor: [[Nick Bostrom]]
tipo:
  - Kindle
asin: OLD
---
# Destaques
`;

  it("keeps the user's own properties exactly as written", () => {
    const out = mergeFrontmatter(note, { asin: 'B07C82TMMD' });
    expect(out).toContain('up: "[[livros.base]]"\n');
    expect(out).toContain('autor: "[[Nick Bostrom]]"\n');
    expect(out).toContain('tipo:\n  - Kindle\n');
    expect(out).toContain('asin: B07C82TMMD\n');
    expect(out).not.toContain('OLD');
    expect(out.endsWith('---\n# Destaques\n')).toBe(true);
  });

  it('adds new keys at the end and replaces multi-line values', () => {
    const out = mergeFrontmatter(note, { tipo: ['Kindle', 'EPUB'], 'kindle-title': 'X: Y' });
    expect(out).toContain('tipo:\n  - Kindle\n  - EPUB\nasin: OLD\n');
    expect(out).toContain("kindle-title: 'X: Y'\n---\n");
  });

  it('quotes wikilinks inside lists and leaves quoted ones alone', () => {
    const text = '---\nrelated:\n  - [[A]]\n  - "[[B]]"\nup: "[[C]]"\n---\nx\n';
    expect(mergeFrontmatter(text, { num: 1 })).toBe(
      '---\nrelated:\n  - "[[A]]"\n  - "[[B]]"\nup: "[[C]]"\nnum: 1\n---\nx\n'
    );
  });

  it('ignores null values and works without frontmatter', () => {
    expect(mergeFrontmatter(note, { asin: null })).toContain('asin: OLD');
    expect(mergeFrontmatter('texto', { a: 1 })).toBe('---\na: 1\n---\ntexto\n');
  });
});
