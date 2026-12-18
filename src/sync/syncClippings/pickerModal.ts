import { App, Modal, Setting } from 'obsidian';

/**
 * Tiny modal with one button. The file picker has to be opened from a real tap on iOS,
 * which a command-palette callback alone does not guarantee.
 */
export class ClippingsPickerModal extends Modal {
  constructor(app: App, private readonly onPick: () => void) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.createEl('h3', { text: 'Import file' });
    this.contentEl.createEl('p', {
      text: 'Choose "My Clippings.txt" or the HTML files exported from the Kindle app (you can pick several).',
    });

    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText('Choose file')
        .setCta()
        .onClick(() => {
          this.onPick(); // must run synchronously inside the tap
          this.close();
        })
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
