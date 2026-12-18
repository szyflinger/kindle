import fs from 'fs';
import path from 'path';

import { parseBooks } from './parseBooks';
import { FILE_SEPARATOR, parseNotebookHtml } from './parseNotebookHtml';

const real = fs.readFileSync(
  path.join(__dirname, '__fixtures__/notebook-superinteligencia.html'),
  'utf8'
);

const page = (title: string, items: string) => `<html><body><div class="bodyContainer">
<div class="bookTitle">${title}</div><div class="authors">Fulano</div><hr />
<div class="sectionHeading">Cap 1</div>${items}</div></body></html>`;

describe('Kindle app notebook export (HTML)', () => {
  it('parses a real export', () => {
    const [entry] = parseBooks(real);
    expect(entry.book.title).toBe('Superinteligência');
    expect(entry.book.author).toBe('Nick Bostrom');
    expect(entry.highlights).toHaveLength(1);
    expect(entry.highlights[0]).toMatchObject({
      text: 'Dentro do seu crânio se encontra o responsável pela compreensão do mundo ao',
      location: '218',
      color: 'yellow',
    });
  });

  it('attaches notes, reads pages and merges several files', () => {
    const a = page(
      'Livro A',
      `<div class="noteHeading">Destaque(<span class="annotation_blue">Azul</span>) - Página 12 • Posição 300</div>
       <div class="noteText">Primeiro destaque</div>
       <div class="noteHeading">Nota - Página 12 • Posição 300</div>
       <div class="noteText">Minha nota</div>
       <div class="noteHeading">Marcador - Posição 400</div><div class="noteText"></div>`
    );
    const b = page(
      'Livro B',
      `<div class="noteHeading">Highlight(<span class="annotation_pink">Pink</span>) - Location 55</div>
       <div class="noteText">Other</div>`
    );

    const result = parseNotebookHtml([a, b].join(FILE_SEPARATOR));
    expect(result.map((r) => r.book.title)).toEqual(['Livro A', 'Livro B']);
    expect(result[0].highlights).toEqual([
      expect.objectContaining({
        text: 'Primeiro destaque',
        note: 'Minha nota',
        page: '12',
        location: '300',
        color: 'blue',
      }),
    ]);
    expect(result[1].highlights[0]).toMatchObject({ location: '55', color: 'pink' });
  });
});
