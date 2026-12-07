import { App, Modal as ObsidianModal, Platform } from 'obsidian';
import { get } from 'svelte/store';

import { ConfirmModal } from '~/components/confirmModal';
import { settingsStore } from '~/store';

import Modal from './components/Modal/Modal.svelte';
import { InfoModal } from './components/TipsModal/InfoModal';
import store, { TemplateEditorModalStore } from './store';
import type { TemplateTab } from './types';

const showUnsavedChangesWarningDialog = async (app: App) => {
  const discard = await new ConfirmModal(app, {
    title: 'Unsaved changes',
    message:
      'Are you sure you want to close the template editor without saving? Your changes will be lost.',
    confirmText: 'Discard',
    warning: true,
  }).confirm();

  return discard ? 'discard' : 'cancel';
};

export default class TemplateEditorModal extends ObsidianModal {
  private modalContent: Modal;
  private modalStore: TemplateEditorModalStore;

  constructor(app: App) {
    super(app);
    this.modalStore = store();
  }

  public show(): void {
    this.modalContent = new Modal({
      target: this.contentEl,
      props: {
        store: this.modalStore,
        showTips: (template: TemplateTab) => {
          new InfoModal(this.app, template).open();
        },
        onSave: () => {
          const newFileName = get(this.modalStore.fileNameTemplateField);
          const newFileTemplateField = get(this.modalStore.fileTemplateField);
          const newHighlightTemplateField = get(this.modalStore.highlightTemplateField);

          settingsStore.actions.setFileNameTemplate(newFileName);
          settingsStore.actions.setFileTemplate(newFileTemplateField);
          settingsStore.actions.setHighlightTemplate(newHighlightTemplateField);

          // Show success message
        },
        onClose: async () => {
          const isDirty = get(this.modalStore.isDirty);

          if (isDirty) {
            const result = await showUnsavedChangesWarningDialog(this.app);
            if (result === 'cancel') {
              return;
            }
          }

          this.close();
        },
      },
    });

    this.modalEl.classList.add('mod-settings', 'mod-sidebar-layout');
    if (Platform.isMobile) {
      // phones/tablets: use the whole screen instead of a fixed 85vw x 60vw desktop window
      this.modalEl.style.width = '100vw';
      this.modalEl.style.maxWidth = '100vw';
      this.modalEl.style.height = '100%';
      this.modalEl.style.maxHeight = '100%';
      this.contentEl.style.height = '100%';
      this.contentEl.style.padding = '0';
    } else {
      this.modalEl.style.width = '85vw';
      this.modalEl.style.height = '60vw';
    }

    this.open();
  }

  onClose(): void {
    super.onClose();
    this.modalContent.$destroy();
  }
}
