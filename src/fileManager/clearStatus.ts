import { App, Modal, Notice, Setting, TFile } from 'obsidian';

import type FileManager from '~/fileManager';
import { clearPropertyValue } from '~/utils';

const STATUS = 'status';
const VALUE = 'lendo';

/** Versions 1.0.12 to 1.0.16 wrote the template's status in notes that had it empty */
const clear = (note: string): string => clearPropertyValue(note, STATUS, VALUE);

/** The sync the user wants undone: notes changed since then come selected */
const SINCE = new Date(2027, 0, 1).getTime();

export const findFilledStatus = async (
  fileManager: FileManager,
  files: TFile[]
): Promise<TFile[]> => {
  const found: TFile[] = [];
  for (const file of files) {
    const content = await fileManager.readNote(file);
    if (clear(content) !== content) {
      found.push(file);
    }
  }
  return found.sort((a, b) => b.stat.mtime - a.stat.mtime);
};

export const clearStatusOf = async (
  fileManager: FileManager,
  files: TFile[]
): Promise<number> => {
  let count = 0;
  for (const file of files) {
    // read again: the note may have changed while the dialog was open
    const content = await fileManager.readNote(file);
    const updated = clear(content);
    if (updated !== content) {
      await fileManager.writeNote(file, updated);
      count += 1;
    }
  }
  return count;
};

/** Lets the user choose which of the notes marked "lendo" go back to an empty status */
export class ClearStatusModal extends Modal {
  private selected: Set<TFile>;

  constructor(app: App, private fileManager: FileManager, private files: TFile[]) {
    super(app);
    this.selected = new Set(files.filter((file) => file.stat.mtime >= SINCE));
  }

  onOpen(): void {
    this.titleEl.setText('Limpar status "lendo"');
    this.contentEl.createEl('p', {
      text: 'As notas ligadas voltam a ter o status vazio. Desligue os livros que você está lendo.',
    });

    this.files.forEach((file) => {
      new Setting(this.contentEl)
        .setName(file.basename)
        .setDesc(`Alterada em ${new Date(file.stat.mtime).toLocaleDateString('pt-BR')}`)
        .addToggle((toggle) =>
          toggle.setValue(this.selected.has(file)).onChange((on) => {
            if (on) {
              this.selected.add(file);
            } else {
              this.selected.delete(file);
            }
          })
        );
    });

    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText('Cancelar').onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText('Limpar')
          .setCta()
          .onClick(() => {
            this.close();
            clearStatusOf(this.fileManager, [...this.selected])
              .then((count) => new Notice(`Kindle: status limpo em ${count} nota(s)`))
              .catch((error) => {
                console.error('Kindle: could not clear status', error);
                new Notice(`Kindle: ${String(error)}`, 8000);
              });
          })
      );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
