import cheerio, { Root } from 'cheerio';
import { requestUrl } from 'obsidian';
import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';

type DomResult = {
  dom: Root;
  didNavigateUrl: string;
};

type LoadRemoteDomOptions = {
  log?: boolean;
  label?: string;
  /** Public pages (book details) can be read without the Amazon cookie */
  anonymous?: boolean;
};

export class AmazonSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AmazonSessionError';
  }
}

// Amazon serves a different (JS-heavy) layout to mobile browsers, so always ask for the desktop one
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

const looksLikeSignInPage = (html: string): boolean =>
  /name=["']signIn["']|id=["']ap_email["']|id=["']ap_password["']/.test(html);

/**
 * Loads a page from Amazon using Obsidian's `requestUrl` (native HTTP on iOS/Android,
 * no CORS) and the user's Amazon session cookie, then parses it with cheerio.
 *
 * Replaces the Electron BrowserWindow used by the desktop-only plugin.
 */
export const loadRemoteDom = async (
  targetUrl: string,
  _timeout = 0,
  options: LoadRemoteDomOptions = {}
): Promise<DomResult> => {
  const shouldLog = options.log !== false;
  const labelPrefix = options.label ? `${options.label}: ` : '';
  const cookie = get(settingsStore).amazonCookie;

  const useCookie = Boolean(cookie);

  if (!useCookie && !options.anonymous) {
    throw new AmazonSessionError(
      'No Amazon cookie configured. Paste it in the plugin settings (or use the Safari bookmarklet).'
    );
  }

  if (shouldLog) {
    ee.emit('syncLog', `${labelPrefix}Requesting page…`);
  }

  const response = await requestUrl({
    url: targetUrl,
    method: 'GET',
    headers: {
      ...(useCookie ? { Cookie: cookie } : {}),
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    throw: false,
  });

  if (response.status === 401 || response.status === 403) {
    throw new AmazonSessionError(`Amazon refused the request (HTTP ${response.status}).`);
  }

  if (response.status >= 400) {
    throw new Error(`Amazon returned HTTP ${response.status} for ${targetUrl}`);
  }

  const html = response.text;

  if (/captchacharacters|Type the characters you see/i.test(html)) {
    throw new Error('Amazon asked for a captcha; try again later');
  }

  if (useCookie && looksLikeSignInPage(html)) {
    throw new AmazonSessionError('Amazon cookie expired or invalid. Paste a fresh one.');
  }

  if (shouldLog) {
    ee.emit('syncLog', `${labelPrefix}Parsing HTML…`);
  }

  return { dom: cheerio.load(html), didNavigateUrl: targetUrl };
};
