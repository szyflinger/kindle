// Runs the plugin's non-UI code paths; bundled and executed WITHOUT Node globals to mimic iOS
import { mergeFrontmatter } from '~/utils/frontmatter';
import { getRenderers } from '~/rendering';
import { parsePayload } from '~/sync/syncClipboard/parsePayload';
import { parseBooks } from '~/sync/syncClippings/parseBooks';
import { bookToFrontMatter } from '~/fileManager/mappers';
import { settingsStore } from '~/store';

export const run = (payload: string, clippings: string): string => {
  const parsed = parsePayload(payload);
  const { book, highlights } = parsed[0];
  const renderers = getRenderers();
  const content = renderers.fileRenderer.render({ book, highlights });
  const merged = mergeFrontmatter(content, bookToFrontMatter(book, highlights.length));
  const clip = parseBooks(clippings);
  void settingsStore;
  return JSON.stringify({ merged, clipBooks: clip.length, fileName: renderers.fileNameRenderer.render(book, {}) });
};
