import matter from 'gray-matter';

const BLOCK = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;
const KEY_LINE = /^([^\s:#"'-][^:]*):(?:[ \t]+(.*))?$/;
const EMPTY = /^(?:null|~|""|'')?$/;

const isContinuation = (line: string | undefined): boolean =>
  line !== undefined && /^(?:\s+\S|-\s|-$)/.test(line);

/** Parsed frontmatter, or {} when the YAML is missing or invalid (never throws) */
export const readFrontmatter = (note: string): Record<string, unknown> => {
  try {
    // the options argument disables gray-matter's cache, which returns {} after a failed parse
    return matter(note, {}).data as Record<string, unknown>;
  } catch {
    return {};
  }
};

const parses = (line: string): boolean => {
  try {
    matter(`---\n${line}\n---\n`, {});
    return true;
  } catch {
    return false;
  }
};

/**
 * Makes the frontmatter readable by Obsidian without touching anything that already is:
 *  - `up: [[Note]]` (a list inside a list for YAML) becomes `up: "[[Note]]"`
 *  - the same link already expanded by an old version (`up:` + `- - Note`) is folded back
 *  - values that are invalid YAML, e.g. a title with ": " in it, are quoted
 */
export const repairFrontmatterLines = (lines: string[]): string[] => {
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(
      /^(\s*(?:-\s+|[^\s:#-][^:]*:\s+))(\[\[[^\]"]+\]\])\s*$/,
      '$1"$2"'
    );
    const [, key, value = ''] = KEY_LINE.exec(line) ?? [];

    if (key === undefined) {
      out.push(line);
      continue;
    }

    const nested = /^\s*-\s+-\s+(.+?)\s*$/.exec(lines[i + 1] ?? '');
    if (value === '' && nested && !isContinuation(lines[i + 2])) {
      out.push(`${key}: "[[${nested[1].replace(/^(['"])(.*)\1$/, '$2')}]]"`);
      i += 1;
      continue;
    }

    if (value !== '' && !isContinuation(lines[i + 1]) && !parses(line)) {
      const inner = /^"(.*)"$/.exec(value.trim())?.[1] ?? value.trim();
      out.push(`${key}: ${JSON.stringify(inner)}`);
      continue;
    }

    out.push(line);
  }

  return out;
};

const splitNote = (
  note: string
): { lines: string[]; rest: string; eol: string } | undefined => {
  const block = BLOCK.exec(note);
  return block
    ? {
        lines: block[1] ? block[1].split(/\r?\n/) : [],
        rest: note.slice(block[0].length),
        eol: block[0].includes('\r\n') ? '\r\n' : '\n',
      }
    : undefined;
};

/** Single-line `key: value` entries that have a value */
const filledEntries = (lines: string[]): Map<string, string> => {
  const entries = new Map<string, string>();
  lines.forEach((line, i) => {
    const [, key, value = ''] = KEY_LINE.exec(line) ?? [];
    if (key && !EMPTY.test(value.trim()) && !isContinuation(lines[i + 1])) {
      entries.set(key, line);
    }
  });
  return entries;
};

/** Properties that exist in the note but have no value */
export const emptyProperties = (note: string): string[] => {
  const lines = splitNote(note)?.lines ?? [];
  return lines
    .filter((line, i) => {
      const match = KEY_LINE.exec(line);
      return match && EMPTY.test((match[2] ?? '').trim()) && !isContinuation(lines[i + 1]);
    })
    .map((line) => KEY_LINE.exec(line)[1]);
};

/** Property names that get a value when the note is rendered from the template */
export const filledProperties = (note: string): string[] => [
  ...filledEntries(repairFrontmatterLines(splitNote(note)?.lines ?? [])).keys(),
];

/**
 * Copies values from a freshly rendered note into properties of an existing note that are still
 * empty. Anything already filled in, and properties the user deleted, are left alone. `only`
 * restricts which properties can be filled.
 */
export const fillEmptyProperties = (
  note: string,
  rendered: string,
  only?: string[]
): string => {
  const target = splitNote(note);
  const source = splitNote(rendered);
  if (!target || !source) {
    return note;
  }

  const values = filledEntries(repairFrontmatterLines(source.lines));
  const empty = new Set(emptyProperties(note));
  const lines = target.lines.map((line) => {
    const key = KEY_LINE.exec(line)?.[1];
    return key && empty.has(key) && values.has(key) && (!only || only.includes(key))
      ? values.get(key)
      : line;
  });

  return `---${target.eol}${lines.join(target.eol)}${target.eol}---${target.eol}${
    target.rest
  }`;
};

/** Removes a property, but only when it has no value. The rest of the note stays as written. */
export const removeEmptyProperty = (note: string, property: string): string => {
  const target = splitNote(note);
  if (!target || !emptyProperties(note).includes(property)) {
    return note;
  }

  const lines = target.lines.filter((line) => KEY_LINE.exec(line)?.[1] !== property);
  return `---${target.eol}${lines.join(target.eol)}${target.eol}---${target.eol}${
    target.rest
  }`;
};

/** Plain text of a property: the first item of a list, without `[[ ]]` or a link alias */
export const linkText = (value: unknown): string | undefined => {
  const first: unknown = Array.isArray(value) ? value.flat(3)[0] : value;
  return typeof first === 'string' || typeof first === 'number'
    ? String(first)
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
        .trim() || undefined
    : undefined;
};

/** Properties of a template whose value comes from the book (`{{ }}` or `{% %}`), not fixed text */
export const bookProperties = (template: string): string[] =>
  (splitNote(template)?.lines ?? [])
    .filter((line) => /{{|{%/.test(line))
    .map((line) => KEY_LINE.exec(line)?.[1])
    .filter((key): key is string => key !== undefined);

/** Empties a single-line property, but only when it has exactly this text */
export const clearPropertyValue = (note: string, property: string, value: string): string => {
  const target = splitNote(note);
  if (!target) {
    return note;
  }

  const lines = target.lines.map((line, i) => {
    const match = KEY_LINE.exec(line);
    return match?.[1] === property &&
      (match[2] ?? '').trim().replace(/^(['"])(.*)\1$/, '$2') === value &&
      !isContinuation(target.lines[i + 1])
      ? `${property}:`
      : line;
  });
  return `---${target.eol}${lines.join(target.eol)}${target.eol}---${target.eol}${
    target.rest
  }`;
};
