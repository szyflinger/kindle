import cheerio from 'cheerio';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';

/** Marker used to join several selected files into one string */
export const FILE_SEPARATOR = '\n<!--kindle-file-separator-->\n';

const COLORS: Record<string, Highlight['color']> = {
  yellow: 'yellow',
  amarelo: 'yellow',
  blue: 'blue',
  azul: 'blue',
  pink: 'pink',
  rosa: 'pink',
  orange: 'orange',
  laranja: 'orange',
};

const NOTE_WORDS = /^(nota|note|notiz)\b/i;

export const isNotebookHtml = (content: string): boolean =>
  content.includes('class="noteHeading"') || content.includes("class='noteHeading'");

const clean = (text: string): string => text.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * Parses the "Export notebook" HTML that the Kindle app (iOS/Android) emails or saves.
 * Works for any book, including EPUBs sent with Send to Kindle.
 */
const parseOne = (html: string): BookHighlight | undefined => {
  const $ = cheerio.load(html);

  const title = clean($('.bookTitle').first().text());
  if (!title) {
    return undefined;
  }

  const author = clean($('.authors').first().text()).replace(/^por\s+/i, '');

  const highlights: Highlight[] = [];

  $('.noteHeading').each((_, el) => {
    const heading = $(el);
    const headingText = clean(heading.text());
    // the text right after this heading; a bookmark has none and must not take the next one's
    const text = clean(heading.nextUntil('.noteHeading', '.noteText').first().text());
    if (!text) {
      return;
    }

    // "Destaque(Amarelo) - 1. Chapter name > Posição 176": the chapter could mention a page too
    const position = headingText.slice(headingText.lastIndexOf('>') + 1);
    const location = /(?:posi[çc][ãa]o|location|loc\.?)\s+([\d.,]+)/i
      .exec(position)?.[1]
      .replace(/[.,]/g, '');
    const page = /(?:p[áa]gina|page)\s+([\w.-]+)/i.exec(position)?.[1];
    const colorName = clean(heading.find('span[class^="annotation_"]').first().text());
    const color = COLORS[colorName.toLowerCase()];

    if (NOTE_WORDS.test(headingText)) {
      // A note is attached to the highlight at the same position (the app lists it right after)
      const target =
        [...highlights].reverse().find((h) => !h.note && h.location === location) ??
        highlights[highlights.length - 1];

      if (target && (target.location === location || !location)) {
        target.note = text;
      } else {
        highlights.push({ id: hash(text), text: '', note: text, location, page });
      }
      return;
    }

    if (/^(marcador|bookmark)/i.test(headingText)) {
      return;
    }

    highlights.push({ id: hash(text), text, location, page, color });
  });

  return {
    book: { id: hash(title), title, author },
    highlights,
  };
};

export const parseNotebookHtml = (content: string): BookHighlight[] =>
  content
    .split(FILE_SEPARATOR)
    .filter(isNotebookHtml)
    .map(parseOne)
    .filter((b): b is BookHighlight => !!b && b.highlights.length > 0);
