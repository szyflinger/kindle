import matter from 'gray-matter';

/**
 * Remove any falsy or undefined values from nested object
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sanitize = (obj: any): any => {
  return JSON.parse(
    JSON.stringify(obj, (_key, value) => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return value === null ? undefined : value;
    })
  );
};

const FRONTMATTER_BLOCK = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** YAML for a single `key: value` entry, without the --- delimiters */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const dumpEntry = (key: string, value: any): string =>
  matter
    .stringify('', { [key]: value })
    .replace(/^---\r?\n/, '')
    .replace(/\r?\n---\s*$/, '')
    .replace(/\s+$/, '');

/**
 * An unquoted `up: [[Note]]` is YAML for a list inside a list, which Obsidian shows as an invalid
 * property. Quoting it (`up: "[[Note]]"`) makes it the link property Obsidian expects.
 */
const quoteBareWikilink = (line: string): string =>
  line.replace(/^(\s*(?:-\s+|[^\s:#-][^:]*:\s+))(\[\[[^\]"]+\]\])\s*$/, '$1"$2"');

/**
 * Sets the given keys in the note's frontmatter and leaves everything else exactly as written.
 *
 * Going through a YAML parser and serializer would rewrite the user's own properties, e.g. turn
 * the unquoted link `up: [[livros.base]]` into a nested list `[["livros.base"]]`.
 */
export const mergeFrontmatter = (
  textWithFrontMatter: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  newFrontMatter: Record<string, any>
): string => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const cleanFrontmatter = sanitize(newFrontMatter) as Record<string, unknown>;
  const block = FRONTMATTER_BLOCK.exec(textWithFrontMatter);

  if (!block) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const { data, content } = matter(textWithFrontMatter);
    return matter.stringify(content, Object.assign({}, data, cleanFrontmatter));
  }

  const eol = block[0].includes('\r\n') ? '\r\n' : '\n';
  let lines = block[1] ? block[1].split(/\r?\n/) : [];

  for (const [key, value] of Object.entries(cleanFrontmatter)) {
    const entry = dumpEntry(key, value).split(/\r?\n/);
    const keyLine = new RegExp(`^(?:${escapeRegExp(key)}|"${escapeRegExp(key)}"):(?:\\s|$)`);
    const start = lines.findIndex((line) => keyLine.test(line));

    if (start === -1) {
      lines = [...lines, ...entry];
      continue;
    }

    let end = start + 1;
    while (end < lines.length && /^(\s+\S|-\s|-$)/.test(lines[end])) {
      end += 1;
    }
    lines = [...lines.slice(0, start), ...entry, ...lines.slice(end)];
  }

  lines = lines.map(quoteBareWikilink);

  const rest = textWithFrontMatter.slice(block[0].length);
  return `---${eol}${lines.join(eol)}${eol}---${eol}${rest}`;
};
