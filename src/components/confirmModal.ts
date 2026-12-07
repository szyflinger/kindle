import { App, Modal } from 'obsidian';

type ConfirmOptions = {
  title: string;
  message: string;
  confirmText: string;
  cancelText?: string;
  warning?: boolean;
};

/** Cross-platform replacement for Electron's dialog.showMessageBox */
export class ConfirmModal extends Modal {
  private resolved = false;
  private resolvePromise!: (value: boolean) => void;

  constructor(app: App, private options: ConfirmOptions) {
    super(app);
  }

  public confirm(): Promise<boolean> {
    return new Promise((resolve) => {
      this.resolvePromise = resolve;
      this.open();
    });
  }

  public onOpen(): void {
    this.titleEl.setText(this.options.title);
    const lines = this.options.message.split('\n');
    lines.forEach((line) => this.contentEl.createEl('p', { text: line }));

    const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });

    buttons
      .createEl('button', { text: this.options.cancelText ?? 'Cancel' })
      .addEventListener('click', () => this.finish(false));

    buttons
      .createEl('button', {
        text: this.options.confirmText,
        cls: this.options.warning ? 'mod-warning' : 'mod-cta',
      })
      .addEventListener('click', () => this.finish(true));
  }

  public onClose(): void {
    if (!this.resolved) {
      this.resolved = true;
      this.resolvePromise(false);
    }
  }

  private finish(value: boolean): void {
    this.resolved = true;
    this.resolvePromise(value);
    this.close();
  }
}
