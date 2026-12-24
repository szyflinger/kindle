import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, Highlight, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { HighlightIdBlockRefPrefix } from '~/rendering/renderer';
import { settingsStore } from '~/store';
import {
  fillEmptyProperties,
  lastHighlightedPosition,
  mergeFrontmatter,
  readFrontmatter,
  sb,
  StringBuffer,
} from '~/utils';

import { diffLists, simplify } from './helpers';

/** Shorter texts could match an unrelated line of the note */
const MIN_TYPED_LENGTH = 25;

export type RenderedHighlight = {
  line: number;
  highlightId: string;
  text: string;
};

export type DiffResult = {
  remoteHighlight: Highlight;
  nextRenderedHighlight?: RenderedHighlight;
  nextHighlight?: Highlight;
  previousRenderedHighlight?: RenderedHighlight;
  previousHighlight?: Highlight;
};

const REF = new RegExp(`^(.*?)\\s*\\${HighlightIdBlockRefPrefix}(\\S+)\\s*$`);

export class DiffManager {
  private fileBuffer: StringBuffer;
  private rendered: RenderedHighlight[];

  public static async create(
    fileManager: FileManager,
    kindleFile: KindleFile
  ): Promise<DiffManager> {
    const manager = new DiffManager(fileManager, kindleFile);
    await manager.load();
    return manager;
  }

  private constructor(private fileManager: FileManager, private kindleFile: KindleFile) {}

  private async load(): Promise<void> {
    this.fileBuffer = sb(await this.fileManager.readFile(this.kindleFile));
    this.rendered = this.fileBuffer
      .match(REF)
      .filter((entry) => entry.match != null)
      .map(({ line, match }) => ({ line, text: match[1], highlightId: match[2] }));
  }

  public get content(): string {
    return this.fileBuffer.toString();
  }

  public diff(remoteHighlights: Highlight[]): DiffResult[] {
    // Highlights the user typed or pasted in the note themselves have no block reference
    const lines = new Set(this.fileBuffer.toString().split('\n').map(simplify));
    const isTyped = (text: string): boolean =>
      text.length >= MIN_TYPED_LENGTH && lines.has(simplify(text));

    return diffLists(remoteHighlights, this.rendered).filter(
      ({ remoteHighlight }) => !isTyped(remoteHighlight.text)
    );
  }

  /**
   * Lines a rendered highlight takes in the note, worked out from the template and checked
   * against the note itself, which may have been edited or written with an older template.
   */
  private blockRange(
    highlight: Highlight | undefined,
    at: RenderedHighlight
  ): [number, number] {
    const lines = this.fileBuffer.toString().split('\n');
    const template = highlight
      ? getRenderers().highlightRenderer.render(highlight, this.kindleFile.book).split('\n')
      : [];
    const refIndex = template.findIndex((l) => REF.test(l));
    const same = (templateIndex: number): boolean =>
      lines[at.line - 1 + templateIndex - refIndex]?.trim() === template[templateIndex].trim();

    const start = refIndex > 0 && same(0) ? at.line - refIndex : at.line;

    if (refIndex >= 0 && refIndex === template.length - 1) {
      return [start, at.line];
    }
    if (refIndex >= 0 && same(template.length - 1)) {
      return [start, at.line + template.length - 1 - refIndex];
    }

    // Unknown layout: up to the next highlight or heading, without trailing blank lines
    let end = at.line;
    while (
      end < lines.length &&
      !/^#{1,6}\s/.test(lines[end]) &&
      !this.rendered.some((r) => r.line === end + 1)
    ) {
      end += 1;
    }
    while (end > at.line && lines[end - 1].trim() === '') {
      end -= 1;
    }
    return [start, end];
  }

  /** Line where a new highlight goes, or undefined when the note has no highlights yet */
  private insertionLine(diff: DiffResult): number | undefined {
    if (diff.nextRenderedHighlight) {
      return this.blockRange(diff.nextHighlight, diff.nextRenderedHighlight)[0];
    }

    // Right after the last known highlight: the end of the file may be another section (# Log)
    const previous = diff.previousRenderedHighlight ?? this.rendered[this.rendered.length - 1];
    return previous && this.blockRange(diff.previousHighlight, previous)[1] + 1;
  }

  /**
   * Adds the first highlights of a note: at the end of its highlights section, if there is one,
   * or else at the end of the note.
   */
  private addFirstHighlights(contents: string[]): string {
    const lines = this.fileBuffer.toString().split('\n');
    const templateHeading = /^(#{1,6} .+)$(?![\s\S]*^#{1,6} )/m.exec(
      (get(settingsStore).fileTemplate ?? '').split(/{{\s*highlights\s*}}/)[0]
    )?.[1];

    const start = lines.findIndex(
      (line) =>
        /^#{1,6}\s+(destaques|highlights)\s*$/i.test(line) ||
        (templateHeading !== undefined && line.trim() === templateHeading.trim())
    );
    if (start === -1) {
      return this.fileBuffer.append(contents).toString();
    }

    const level = /^#+/.exec(lines[start])[0].length;
    const next = lines.findIndex(
      (line, i) => i > start && (/^(#{1,6})\s/.exec(line)?.[1].length ?? 7) <= level
    );
    let end = next === -1 ? lines.length : next;
    while (end > start + 1 && lines[end - 1].trim() === '') {
      end -= 1;
    }

    const after = lines.slice(end);
    return [
      ...lines.slice(0, end),
      '',
      ...contents,
      ...(after.length === 0 || after[0].trim() === '' ? [] : ['']),
      ...after,
    ].join('\n');
  }

  /** Writes new highlights and fills in empty properties. Returns whether the note changed. */
  public async applyDiffs(
    remoteBook: Book,
    remoteHighlights: Highlight[],
    diffs: DiffResult[],
    valueSources: string[] = []
  ): Promise<boolean> {
    const { highlightRenderer } = getRenderers();

    const entries = diffs.map((diff) => ({
      line: this.insertionLine(diff),
      content: highlightRenderer.render(diff.remoteHighlight, this.kindleFile.book),
    }));

    let content =
      this.rendered.length > 0 || entries.length === 0
        ? this.fileBuffer.insertLinesAt(entries.sort((a, b) => a.line - b.line)).toString()
        : this.addFirstHighlights(entries.map((e) => e.content));

    for (const source of valueSources) {
      content = fillEmptyProperties(content, source);
    }

    const properties = readFrontmatter(content);
    const lastPage =
      Number(lastHighlightedPosition(remoteHighlights).lastHighlightedPage) || 0;
    if ('ultima_pagina' in properties && lastPage > (Number(properties.ultima_pagina) || 0)) {
      content = mergeFrontmatter(content, { ultima_pagina: lastPage });
    }

    // A file import can hold fewer highlights than the note already has
    const count = Math.max(remoteHighlights.length, this.rendered.length + diffs.length);

    return this.fileManager.updateFile(this.kindleFile, remoteBook, content, count);
  }
}
