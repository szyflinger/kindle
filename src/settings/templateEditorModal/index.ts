import { App, Modal, Notice, Platform, Setting } from 'obsidian';
import { get } from 'svelte/store';

import {
  DefaultFileNameTemplate,
  DefaultFileTemplate,
  DefaultHighlightTemplate,
} from '~/rendering';
import { FileNameRenderer, FileRenderer } from '~/rendering/renderer';
import { settingsStore } from '~/store';

import data from './data';

type Key = 'name' | 'file' | 'highlight';

const LABELS: Record<Key, string> = {
  name: 'File name',
  file: 'File content',
  highlight: 'Highlight',
};

const DEFAULTS: Record<Key, string> = {
  name: DefaultFileNameTemplate,
  file: DefaultFileTemplate,
  highlight: DefaultHighlightTemplate,
};

/**
 * Plain native modal (no Svelte, no desktop layout): a dropdown, one textarea, 3 buttons.
 * Works on iPhone, where the old split-pane editor was unusable.
 */
export default class TemplateEditorModal extends Modal {
  private values: Record<Key, string>;
  private current: Key = 'file';
  private textarea: HTMLTextAreaElement;

  constructor(app: App) {
    super(app);
    const s = get(settingsStore);
    this.values = {
      name: s.fileNameTemplate || DefaultFileNameTemplate,
      file: s.fileTemplate || DefaultFileTemplate,
      highlight: s.highlightTemplate || DefaultHighlightTemplate,
    };
  }

  public show(): void {
    this.open();
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    if (Platform.isMobile) {
      this.modalEl.style.width = '100vw';
      this.modalEl.style.maxWidth = '100vw';
    }

    contentEl.createEl('h3', { text: 'Templates' });

    new Setting(contentEl).setName('Template').addDropdown((dd) => {
      // eslint-disable-next-line @typescript-eslint/no-misused-promises
      (Object.keys(LABELS) as Key[]).forEach((k) => dd.addOption(k, LABELS[k]));
      dd.setValue(this.current).onChange((v) => {
        this.values[this.current] = this.textarea.value;
        this.current = v as Key;
        this.textarea.value = this.values[this.current];
      });
    });

    this.textarea = contentEl.createEl('textarea');
    this.textarea.value = this.values[this.current];
    this.textarea.rows = 16;
    this.textarea.style.width = '100%';
    this.textarea.style.fontFamily = 'var(--font-monospace)';
    this.textarea.style.fontSize = '14px';
    this.textarea.spellcheck = false;
    this.textarea.autocapitalize = 'off';

    new Setting(contentEl)
      .addButton((b) =>
        b.setButtonText('Default').onClick(() => {
          this.textarea.value = DEFAULTS[this.current];
        })
      )
      .addButton((b) =>
        b
          .setButtonText('Save')
          .setCta()
          .onClick(() => this.save())
      );
  }

  private save(): void {
    this.values[this.current] = this.textarea.value;

    try {
      const sample = data[0];
      new FileNameRenderer(this.values.name).render(sample.book, sample.metadata);
      new FileRenderer(this.values.file, this.values.highlight).render(sample);
    } catch (error) {
      new Notice(`Invalid template: ${(error as Error).message}`, 8000);
      return;
    }

    // An untouched default is stored as "none", so improvements to the default keep applying
    const custom = (key: Key) => (this.values[key] === DEFAULTS[key] ? '' : this.values[key]);
    settingsStore.actions.setFileNameTemplate(custom('name'));
    settingsStore.actions.setFileTemplate(custom('file'));
    settingsStore.actions.setHighlightTemplate(custom('highlight'));
    new Notice('Templates saved');
    this.close();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
