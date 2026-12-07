import type { Highlight } from '~/models';

const firstNumber = (value?: string | null): number | undefined => {
  const match = /\d+/.exec(value ?? '');
  return match ? Number(match[0]) : undefined;
};

/**
 * The furthest page and location reached by any highlight. Amazon's notebook does not expose
 * the real reading position, so this is the best available "how far I got" signal.
 */
export const lastHighlightedPosition = (
  highlights: Highlight[]
): { lastHighlightedPage?: string; lastHighlightedLocation?: string } => {
  const pages = highlights
    .map((h) => firstNumber(h.page))
    .filter((n): n is number => n != null);
  const locations = highlights
    .map((h) => firstNumber(h.location))
    .filter((n): n is number => n != null);

  return {
    lastHighlightedPage: pages.length ? String(Math.max(...pages)) : undefined,
    lastHighlightedLocation: locations.length ? String(Math.max(...locations)) : undefined,
  };
};
