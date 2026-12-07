import { lastHighlightedPosition } from './lastHighlightedPosition';

describe('lastHighlightedPosition', () => {
  it('returns the furthest page and location', () => {
    expect(
      lastHighlightedPosition([
        { id: '1', text: 'a', page: '12', location: '120-121' },
        { id: '2', text: 'b', page: '40', location: '99' },
        { id: '3', text: 'c', page: null as unknown as string, location: '450' },
      ])
    ).toEqual({ lastHighlightedPage: '40', lastHighlightedLocation: '450' });
  });

  it('is undefined when highlights have no position', () => {
    expect(lastHighlightedPosition([{ id: '1', text: 'a' }])).toEqual({
      lastHighlightedPage: undefined,
      lastHighlightedLocation: undefined,
    });
  });
});
