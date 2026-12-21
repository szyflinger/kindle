import type FileManager from '~/fileManager';
import type { Book, Highlight, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { HighlightIdBlockRefPrefix } from '~/rendering/renderer';
import {
  fillEmptyProperties,
  lastHighlightedPosition,
  mergeFrontmatter,
  readFrontmatter,
  sb,
  StringBuffer,
} from '~/utils';

import { diffLists } from './helpers';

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
    return diffLists(remoteHighlights, this.rendered);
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

    let content = this.fileBuffer
      .insertLinesAt(
        entries.filter((e) => e.line !== undefined).sort((a, b) => a.line - b.line)
      )
      .append(entries.filter((e) => e.line === undefined).map((e) => e.content))
      .toString();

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
