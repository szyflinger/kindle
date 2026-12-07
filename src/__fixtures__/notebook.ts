// Synthetic pages that follow the markup the Kindle notebook scraper selects on

export const libraryHtml = `
<div id="kp-notebook-library">
  <div id="B000000001" class="a-row a-spacing-base a-grid-vertical-align a-grid-top kp-notebook-library-each-book">
    <img class="kp-notebook-cover-image" src="https://m.media-amazon.com/images/I/aaa._SY160.jpg" />
    <h2 class="a-size-base-plus kp-notebook-searchable">Hábitos Atômicos</h2>
    <p class="a-spacing-base kp-notebook-searchable">Por: James Clear</p>
    <input type="hidden" id="kp-notebook-annotated-date-B000000001" value="domingo 24 de outubro de 2021" />
  </div>
  <div id="B000000002" class="a-row a-spacing-base a-grid-vertical-align a-grid-top kp-notebook-library-each-book">
    <img class="kp-notebook-cover-image" src="https://m.media-amazon.com/images/I/bbb._SY160.jpg" />
    <h2 class="a-size-base-plus kp-notebook-searchable">Deep Work</h2>
    <p class="a-spacing-base kp-notebook-searchable">By: Cal Newport</p>
    <input type="hidden" id="kp-notebook-annotated-date-B000000002" value="Monday November 15, 2021" />
  </div>
</div>`;

const highlight = (
  text: string,
  color: string,
  location: string,
  header: string,
  note = ''
) => `
  <div class="a-row a-spacing-base">
    <span id="annotationNoteHeader">${header}</span>
    <div class="a-row kp-notebook-highlight kp-notebook-selectable kp-notebook-highlight-${color}">
      <span id="highlight">${text}</span>
    </div>
    <input type="hidden" id="kp-annotation-location" value="${location}" />
    <span id="note">${note}</span>
  </div>`;

export const book1Page1Html = `<html><body>
  ${highlight('Primeira  ', 'yellow', '120', 'Destaque amarelo | Página: 12')}
  ${highlight('Segunda', 'blue', '300', 'Destaque azul | Local: 300', 'linha 1<br>linha 2')}
  <input class="kp-notebook-annotations-next-page-start" value="TOKEN2" />
  <input class="kp-notebook-content-limit-state" value="LIMIT" />
</body></html>`;

export const book1Page2Html = `<html><body>
  ${highlight('Terceira', 'pink', '450', 'Destaque rosa | Página: 40')}
</body></html>`;

export const book2Page1Html = `<html><body>
  ${highlight('Only one', 'orange', '10', 'Destaque laranja | Página: 1')}
</body></html>`;
