import { App, Modal } from 'obsidian';

/** Fallback when the clipboard can't be read automatically: paste the bookmarklet output by hand */
export class PasteModal extends Modal {
  private resolved = false;
  private resolvePromise!: (value: string | null) => void;

  constructor(app: App) {
    super(app);
  }

  public prompt(): Promise<string | null> {
    return new Promise((resolve) => {
      this.resolvePromise = resolve;
      this.open();
    });
  }

  public onOpen(): void {
    this.titleEl.setText('Paste Kindle data');
    this.contentEl.createEl('p', {
      text: 'Run the Kindle bookmarklet in Safari, tap "Copy", then paste the result below.',
    });

    const textarea = this.contentEl.createEl('textarea', {
      attr: { rows: '8', placeholder: '{"v":1,"host":"read.amazon.com","books":[…]}' },
    });
    textarea.style.width = '100%';

    const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
    buttons
      .createEl('button', { text: 'Cancel' })
      .addEventListener('click', () => this.finish(null));
    buttons
      .createEl('button', { text: 'Import', cls: 'mod-cta' })
      .addEventListener('click', () => this.finish(textarea.value));
  }

  public onClose(): void {
    if (!this.resolved) {
      this.resolved = true;
      this.resolvePromise(null);
    }
  }

  private finish(value: string | null): void {
    this.resolved = true;
    this.resolvePromise(value);
    this.close();
  }
}
