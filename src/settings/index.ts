import _ from 'lodash';
import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { get } from 'svelte/store';

import type KindlePlugin from '~/.';
import { AmazonRegions, orderedAmazonRegions } from '~/amazonRegion';
import { BOOKMARKLET_URL } from '~/bookmarklet.generated';
import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';
import { removeDuplicateNotes } from '~/fileManager/removeDuplicates';
import type { AmazonAccountRegion } from '~/models';
import { clearSessionData } from '~/scraper';
import { settingsStore } from '~/store';

import TemplateEditorModal from './templateEditorModal';

const { moment } = window;

type AdapterFile = {
  type: 'folder' | 'file';
};

export class SettingsTab extends PluginSettingTab {
  constructor(app: App, plugin: KindlePlugin, private fileManager: FileManager) {
    super(app, plugin);
    this.app = app;
  }

  public display(): void {
    const { containerEl } = this;

    containerEl.empty();

    this.amazonCookie();
    this.bookmarklet();
    this.templatesEditor();
    this.removeDuplicates();
    this.highlightsFolder();
    this.amazonRegion();
    this.downloadBookMetadata();
    this.syncOnBoot();
    this.ignoredBooks();
    this.sponsorMe();
  }

  private templatesEditor(): void {
    new Setting(this.containerEl)
      .setName('Templates')
      .setDesc('Manage and edit templates for file names and highlight note content')
      .addButton((button) => {
        button
          .setButtonText('Manage')
          .onClick(() => {
            new TemplateEditorModal(this.app).show();
          });
      });
  }

  private removeDuplicates(): void {
    new Setting(this.containerEl)
      .setName('Duplicate notes')
      .setDesc(
        'Finds copies of the same book (names ending in a long number like "Inferno-1796674249915", or the same title in ALL CAPS) and moves them to the trash after you confirm. The original note is kept.'
      )
      .addButton((button) =>
        button.setButtonText('Find and delete').onClick(async () => {
          await removeDuplicateNotes(this.app, this.fileManager.getKindleFiles());
        })
      );
  }

  private amazonCookie(): void {
    const settings = get(settingsStore);

    const syncMessage = settings.lastSyncDate
      ? `Last sync ${moment(settings.lastSyncDate).fromNow()}`
      : 'Sync has never run';

    const descFragment = document.createRange().createContextualFragment(`
      Paste the <code>Cookie</code> header of a signed-in Kindle notebook page
      (<i>Developer tools → Network → notebook → Request headers</i>, on a computer).
      Needed only for the "Amazon Cloud (cookie)" sync; the Safari bookmarklet and
      My Clippings need no cookie.<br/>
      <b>Treat it like a password</b>: it is stored in this plugin's data.json inside your vault.<br/>
      ${this.fileManager.getKindleFiles().length} book(s) synced · ${syncMessage}
    `);

    new Setting(this.containerEl)
      .setName('Amazon cookie')
      .setDesc(descFragment)
      .addTextArea((textArea) => {
        textArea
          .setPlaceholder('session-id=…; at-main=…; ubid-main=…')
          .setValue(settings.amazonCookie)
          .onChange((value) => {
            settingsStore.actions.setAmazonCookie(value);
          });
        textArea.inputEl.rows = 4;
        textArea.inputEl.style.width = '100%';
        textArea.inputEl.setAttribute('autocapitalize', 'off');
        textArea.inputEl.setAttribute('spellcheck', 'false');
      })
      .addButton((button) =>
        button.setButtonText('Clear').onClick(async () => {
          ee.emit('startLogout');

          try {
            await clearSessionData();
            ee.emit('logoutSuccess');
          } catch (error) {
            console.error('Error when trying to logout', error);
            ee.emit('logoutFailure');
          }

          this.display(); // rerender
        })
      );
  }

  private bookmarklet(): void {
    new Setting(this.containerEl)
      .setName('Safari bookmarklet')
      .setDesc(
        'Works on iPhone/iPad without any cookie. 1) Copy it, 2) in Safari bookmark any page, then edit the bookmark and replace its address with the copied text, 3) open your Kindle notebook (read.amazon.com/notebook), sign in, scroll the library to load all books, tap the bookmark, then Copy, 4) in Obsidian run "Sync highlights" → "Safari bookmarklet (clipboard)".'
      )
      .addButton((button) =>
        button.setButtonText('Copy bookmarklet').onClick(async () => {
          try {
            await navigator.clipboard.writeText(BOOKMARKLET_URL);
            new Notice('Kindle: bookmarklet copied', 3000);
          } catch (error) {
            console.error('Could not copy bookmarklet', error);
            new Notice('Kindle: could not access the clipboard', 5000);
          }
        })
      );
  }

  private amazonRegion(): void {
    new Setting(this.containerEl)
      .setName('Amazon region')
      .setDesc(
        "Amazon's kindle reader is region specific. Choose your preferred country/region which has your highlights"
      )
      .addDropdown((dropdown) => {
        orderedAmazonRegions().forEach((region: AmazonAccountRegion) => {
          const account = AmazonRegions[region];
          dropdown.addOption(region, `${account.name} (${account.hostname})`);
        });

        return dropdown
          .setValue(get(settingsStore).amazonRegion)
          .onChange((value: AmazonAccountRegion) => {
            settingsStore.actions.setAmazonRegion(value);
          });
      });
  }

  private highlightsFolder(): void {
    new Setting(this.containerEl)
      .setName('Highlights folder location')
      .setDesc('Vault folder to use for writing book highlight notes')
      .addDropdown((dropdown) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
        const files = (this.app.vault.adapter as any).files as AdapterFile[];
        const folders = _.pickBy(files, (val) => {
          return val.type === 'folder';
        });

        Object.keys(folders).forEach((val) => {
          dropdown.addOption(val, val);
        });
        return dropdown.setValue(get(settingsStore).highlightsFolder).onChange((value) => {
          settingsStore.actions.setHighlightsFolder(value);
        });
      });
  }

  private downloadBookMetadata(): void {
    new Setting(this.containerEl)
      .setName('Download book metadata')
      .setDesc(
        'Download extra book metadata from Amazon.com (Amazon sync only). Switch off to speed sync'
      )
      .addToggle((toggle) =>
        toggle.setValue(get(settingsStore).downloadBookMetadata).onChange((value) => {
          settingsStore.actions.setDownloadBookMetadata(value);
        })
      );
  }

  private syncOnBoot(): void {
    new Setting(this.containerEl)
      .setName('Sync on Startup')
      .setDesc(
        'Automatically sync new Kindle highlights when Obsidian starts  (Amazon sync only)'
      )
      .addToggle((toggle) =>
        toggle.setValue(get(settingsStore).syncOnBoot).onChange((value) => {
          settingsStore.actions.setSyncOnBoot(value);
        })
      );
  }

  private ignoredBooks(): void {
    const currentValue = (get(settingsStore).ignoredBooks ?? []).join('\n');

    new Setting(this.containerEl)
      .setName('Ignored books')
      .setDesc(
        'Books with titles containing any of these phrases will be skipped during sync. One phrase per line, case-insensitive. Tip: use just the main title without subtitles (e.g. "Words of Radiance" instead of the full Amazon title)'
      )
      .addTextArea((textArea) => {
        textArea
          .setPlaceholder('e.g.\nWords of Radiance\nAtomic Habits')
          .setValue(currentValue)
          .onChange((value) => {
            const books = value
              .split('\n')
              .map((line) => line.trim())
              .filter((line) => line !== '');
            settingsStore.actions.setIgnoredBooks(books);
          });
        textArea.inputEl.rows = 6;
        textArea.inputEl.cols = 50;
      });
  }

  private sponsorMe(): void {
    new Setting(this.containerEl)
      .setName('Sponsor')
      .setDesc(
        'Has this plugin enhanced your workflow? Say thanks as a one-time payment and buy me a coffee'
      )
      .addButton((bt) => {
        bt.buttonEl.outerHTML = `<a href="https://www.buymeacoffee.com/hadynz"><img style="height: 35px;" src="https://img.buymeacoffee.com/button-api/?text=Buy me a coffee&emoji=&slug=hadynz&button_colour=BD5FFF&font_colour=ffffff&font_family=Lato&outline_colour=000000&coffee_colour=FFDD00"></a>`;
      });
  }
}
