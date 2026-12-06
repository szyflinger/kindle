/*
 * Kindle export bookmarklet.
 * Run it in Safari on https://read.amazon.com/notebook (or your region's /notebook page).
 * It reads your library and highlights from the signed-in page itself (same origin, so no
 * cookies leave the browser), then shows a JSON blob to copy and import in Obsidian.
 */
(function () {
  var D = document;

  function txt(el) {
    return el ? (el.textContent || '').trim() : '';
  }

  function val(el) {
    return el ? el.value || el.getAttribute('value') || '' : '';
  }

  function br2ln(html) {
    return html ? html.replace(/<br\s*[/]?>/gi, '\n').replace(/<[^>]+>/g, '') : '';
  }

  function parseLibrary(doc) {
    return [].map.call(doc.querySelectorAll('.kp-notebook-library-each-book'), function (el) {
      var cover = el.querySelector('.kp-notebook-cover-image');
      return {
        asin: el.id,
        title: txt(el.querySelector('h2.kp-notebook-searchable')),
        author: txt(el.querySelector('p.kp-notebook-searchable')),
        imageUrl: cover ? cover.getAttribute('src') || '' : '',
        lastAnnotatedDate: val(el.querySelector('[id^="kp-notebook-annotated-date"]')),
        highlights: [],
      };
    });
  }

  function parseHighlights(doc) {
    return [].map.call(doc.querySelectorAll('.a-row.a-spacing-base'), function (row) {
      var header = row.querySelector('#annotationNoteHeader');
      var page = /\d+$/.exec(header ? header.textContent : '');
      var hl = row.querySelector('.kp-notebook-highlight');
      var color = /kp-notebook-highlight-(\S+)/.exec(hl ? hl.getAttribute('class') || '' : '');
      var note = row.querySelector('#note');

      return {
        text: txt(row.querySelector('#highlight')),
        color: color ? color[1] : null,
        location: val(row.querySelector('#kp-annotation-location')),
        page: page ? page[0] : null,
        note: note ? br2ln(note.innerHTML).trim() : '',
      };
    });
  }

  function parseNextPage(doc) {
    var token = doc.querySelector('.kp-notebook-annotations-next-page-start');
    var state = doc.querySelector('.kp-notebook-content-limit-state');
    var tokenValue = val(token);
    return tokenValue ? { token: tokenValue, state: val(state) } : null;
  }

  function highlightsUrl(asin, next) {
    return (
      location.origin +
      '/notebook?asin=' +
      asin +
      '&contentLimitState=' +
      (next ? next.state : '') +
      '&token=' +
      (next ? next.token : '')
    );
  }

  function fetchDoc(url) {
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (html) {
        return new DOMParser().parseFromString(html, 'text/html');
      });
  }

  function fetchBookHighlights(book, onPage) {
    var seen = {};
    var all = [];

    function step(url, pageIndex) {
      return fetchDoc(url).then(function (doc) {
        all = all.concat(parseHighlights(doc));
        onPage(pageIndex);
        var next = parseNextPage(doc);
        if (!next || seen[next.token] || pageIndex >= 200) return all;
        seen[next.token] = true;
        return step(highlightsUrl(book.asin, next), pageIndex + 1);
      });
    }

    return step(highlightsUrl(book.asin), 1).then(function (items) {
      return items.filter(function (h) {
        return h.text || h.note;
      });
    });
  }

  function ui() {
    var old = D.getElementById('kindle-export-overlay');
    if (old) old.remove();

    var box = D.createElement('div');
    box.id = 'kindle-export-overlay';
    box.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:#fff;color:#111;padding:16px;' +
      'font:16px -apple-system,sans-serif;display:flex;flex-direction:column;gap:12px;overflow:auto';
    var status = D.createElement('div');
    var area = D.createElement('textarea');
    area.readOnly = true;
    area.style.cssText = 'flex:1;min-height:180px;width:100%;font:12px monospace';
    var row = D.createElement('div');
    row.style.cssText = 'display:flex;gap:12px';
    var copy = D.createElement('button');
    copy.textContent = 'Copy';
    copy.disabled = true;
    var close = D.createElement('button');
    close.textContent = 'Close';
    [copy, close].forEach(function (b) {
      b.style.cssText = 'flex:1;padding:14px;font-size:17px;border-radius:10px;border:1px solid #888';
    });
    row.appendChild(copy);
    row.appendChild(close);
    box.appendChild(status);
    box.appendChild(area);
    box.appendChild(row);
    D.body.appendChild(box);

    close.onclick = function () {
      box.remove();
    };
    copy.onclick = function () {
      area.select();
      area.setSelectionRange(0, area.value.length);
      var done = function () {
        status.textContent = 'Copied. Now open Obsidian and run the Kindle sync (clipboard).';
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(area.value).then(done, function () {
          D.execCommand('copy');
          done();
        });
      } else {
        D.execCommand('copy');
        done();
      }
    };

    return { status: status, area: area, copy: copy };
  }

  var view = ui();

  if (!/\/notebook/.test(location.pathname)) {
    view.status.textContent = 'Open your Kindle notebook page (…/notebook), then tap this bookmark again.';
    return;
  }

  var books = parseLibrary(D);

  if (books.length === 0) {
    view.status.textContent = 'No books found. Sign in and wait for the library to load.';
    return;
  }

  var failures = [];

  books
    .reduce(function (chain, book, index) {
      return chain.then(function () {
        view.status.textContent = '(' + (index + 1) + '/' + books.length + ') ' + book.title;
        return fetchBookHighlights(book, function (page) {
          view.status.textContent =
            '(' + (index + 1) + '/' + books.length + ') ' + book.title + ' · page ' + page;
        }).then(
          function (highlights) {
            book.highlights = highlights;
          },
          function (error) {
            failures.push(book.title + ': ' + error.message);
          }
        );
      });
    }, Promise.resolve())
    .then(function () {
      var payload = {
        v: 1,
        host: location.hostname,
        books: books.filter(function (b) {
          return b.highlights.length > 0;
        }),
      };
      view.area.value = JSON.stringify(payload);
      view.copy.disabled = false;
      view.status.textContent =
        'Done: ' +
        payload.books.length +
        ' books with highlights. Tap Copy.' +
        (failures.length ? ' Failed: ' + failures.join('; ') : '');
    });
})();
