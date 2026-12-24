import type { Highlight } from '~/models';

import type { DiffResult, RenderedHighlight } from './';

/** Too short to say two highlights are the same just because the words are */
const MIN_TEXT_MATCH = 12;

export const simplify = (text: string): string =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Finds the rendered counterpart of every remote highlight.
 *
 * Ids are 16-bit hashes of the text, which causes two problems handled here: different
 * highlights of one book can share an id (one of them would never be synced), and the same
 * highlight coming from another source with slightly different spacing or punctuation gets a
 * different id (it would be added twice).
 */
export const matchHighlights = (
  remotes: Highlight[],
  renders: RenderedHighlight[]
): Map<Highlight, RenderedHighlight> => {
  const matches = new Map<Highlight, RenderedHighlight>();
  const rendered = renders.map((render) => ({ render, text: simplify(render.text) }));

  for (const remote of remotes) {
    const text = simplify(remote.text);
    const sameId = rendered.filter((r) => r.render.highlightId === remote.id);
    const sharesId = remotes.some((r) => r.id === remote.id && simplify(r.text) !== text);

    const match =
      sameId.length > 0 && !sharesId
        ? sameId[0]
        : rendered.find(
            (r) =>
              r.text !== '' &&
              r.text === simplify(sharesId ? remote.text.split('\n')[0] : remote.text) &&
              (sameId.includes(r) || r.text.length >= MIN_TEXT_MATCH)
          );

    if (match) {
      matches.set(remote, match.render);
    }
  }

  return matches;
};

export const diffLists = (
  remotes: Highlight[],
  renders: RenderedHighlight[]
): DiffResult[] => {
  const matches = matchHighlights(remotes, renders);

  return remotes
    .map((remoteHighlight, index): DiffResult | undefined => {
      if (matches.has(remoteHighlight)) {
        return undefined;
      }

      const next = remotes.slice(index + 1).find((r) => matches.has(r));
      const previous = remotes
        .slice(0, index)
        .reverse()
        .find((r) => matches.has(r));

      return {
        remoteHighlight,
        nextRenderedHighlight: next && matches.get(next),
        nextHighlight: next,
        previousRenderedHighlight: previous && matches.get(previous),
        previousHighlight: previous,
      };
    })
    .filter((d): d is DiffResult => d !== undefined);
};
