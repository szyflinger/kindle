import { writable } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, SyncMode } from '~/models';

type Settings = {
  amazonRegion: AmazonAccountRegion;
  highlightsFolder: string;
  lastSyncDate?: Date;
  lastSyncMode: SyncMode;
  hasStartedSync?: boolean;
  isLoggedIn: boolean;
  /** Cookie header copied from a signed-in read.amazon.* session (replaces the Electron login) */
  amazonCookie: string;
  fileTemplate?: string;
  highlightTemplate?: string;
  fileNameTemplate?: string;
  syncOnBoot: boolean;
  downloadBookMetadata: boolean;
  ignoredBooks: string[];

  // Deprecated - delete eventually
  noteTemplate?: string;
  history?: string;
};

const DEFAULT_SETTINGS: Settings = {
  amazonRegion: 'global',
  highlightsFolder: '/',
  lastSyncMode: 'amazon',
  hasStartedSync: false,
  isLoggedIn: false,
  amazonCookie: '',
  syncOnBoot: false,
  downloadBookMetadata: true,
  ignoredBooks: [],
};

/** Accepts a raw "Cookie: a=b; c=d" header, with or without the prefix and line breaks */
export const normalizeCookie = (value: string): string =>
  value
    .replace(/^\s*cookie:\s*/i, '')
    .replace(/[\r\n]+/g, ' ')
    .trim();

// Default highlight template up to 1.0.11, which left "- [página ]()" on highlights without a page.
// The editor saves the default text as if it were customized, so it has to be recognized here.
const OLD_DEFAULT_HIGHLIGHT_TEMPLATE =
  '{{ text }}\n\n{{createdDate|date("DD/MM/YYYY")}} - [página {{page}}]({{appLink}}){% if note %}{{note}}{% endif %}\n***';

const createSettingsStore = () => {
  const store = writable(DEFAULT_SETTINGS);

  let _plugin!: KindlePlugin;

  // Load settings data from disk into store
  const initialize = async (plugin: KindlePlugin): Promise<void> => {
    const data = Object.assign({}, DEFAULT_SETTINGS, await plugin.loadData()) as Settings;

    const settings: Settings = {
      ...data,
      lastSyncDate: data.lastSyncDate ? new Date(data.lastSyncDate) : undefined,
      highlightTemplate:
        data.highlightTemplate?.trim() === OLD_DEFAULT_HIGHLIGHT_TEMPLATE
          ? undefined
          : data.highlightTemplate,
    };

    store.set(settings);

    _plugin = plugin;
  };

  ee.on('resyncComplete', () => {
    store.update((state) => {
      state.lastSyncDate = new Date();
      return state;
    });
  });

  ee.on('syncSessionStart', (mode) => {
    store.update((state) => {
      state.lastSyncMode = mode;
      state.hasStartedSync = true;
      return state;
    });
  });

  ee.on('syncSessionSuccess', () => {
    store.update((state) => {
      state.lastSyncDate = new Date();
      return state;
    });
  });

  // Listen to any change to store, and write to disk
  store.subscribe((settings) => {
    if (_plugin) {
      // Transform settings fields for serialization
      const data = {
        ...settings,
        lastSyncDate: settings.lastSyncDate ? settings.lastSyncDate.toJSON() : undefined,
      };

      _plugin
        .saveData(data)
        .catch((err) => console.error(`Error saving settings: ${String(err)}`));
    }
  });

  const setHighlightsFolder = (value: string) => {
    store.update((state) => {
      state.highlightsFolder = value;
      return state;
    });
  };

  const login = () => {
    store.update((state) => {
      state.isLoggedIn = true;
      return state;
    });
  };

  const logout = () => {
    store.update((state) => {
      state.isLoggedIn = false;
      state.amazonCookie = '';
      return state;
    });
  };

  const setAmazonCookie = (value: string) => {
    store.update((state) => {
      state.amazonCookie = normalizeCookie(value);
      state.isLoggedIn = false; // must be re-validated on next sync
      return state;
    });
  };

  const setHighlightTemplate = (value: string) => {
    store.update((state) => {
      state.highlightTemplate = value;
      return state;
    });
  };

  const setFileTemplate = (value: string) => {
    store.update((state) => ({ ...state, fileTemplate: value }));
  };

  const setFileNameTemplate = (value: string) => {
    store.update((state) => ({ ...state, fileNameTemplate: value }));
  };

  const setSyncOnBoot = (value: boolean) => {
    store.update((state) => {
      state.syncOnBoot = value;
      return state;
    });
  };

  const setDownloadBookMetadata = (value: boolean) => {
    store.update((state) => {
      state.downloadBookMetadata = value;
      return state;
    });
  };

  const setAmazonRegion = (value: AmazonAccountRegion) => {
    store.update((state) => {
      state.amazonRegion = value;
      return state;
    });
  };

  const setIgnoredBooks = (value: string[]) => {
    store.update((state) => {
      state.ignoredBooks = value;
      return state;
    });
  };

  return {
    store,
    subscribe: store.subscribe,
    initialize,
    actions: {
      setHighlightsFolder,
      login,
      logout,
      setAmazonCookie,
      setFileTemplate,
      setFileNameTemplate,
      setHighlightTemplate,
      setSyncOnBoot,
      setDownloadBookMetadata,
      setAmazonRegion,
      setIgnoredBooks,
    },
  };
};

export const settingsStore = createSettingsStore();
