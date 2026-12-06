import { requestUrl } from 'obsidian';

import { settingsStore } from '~/store';

import { AmazonSessionError, loadRemoteDom } from './loadRemoteDom';

const mockRequest = requestUrl as unknown as jest.Mock;

describe('loadRemoteDom (requestUrl + cookie)', () => {
  beforeEach(() => {
    mockRequest.mockReset();
    settingsStore.actions.setAmazonCookie('Cookie: at-main=abc; session-id=1\n');
  });

  it('sends the normalized cookie and desktop user agent, and parses the html', async () => {
    mockRequest.mockResolvedValue({ status: 200, text: '<h2 class="x">Hello</h2>' });

    const { dom } = await loadRemoteDom('https://read.amazon.com/notebook');

    const call = mockRequest.mock.calls[0][0] as { headers: Record<string, string> };
    expect(call.headers.Cookie).toBe('at-main=abc; session-id=1');
    expect(call.headers['User-Agent']).toContain('Macintosh');
    expect(dom('h2.x').text()).toBe('Hello');
  });

  it('fails clearly without a cookie', async () => {
    settingsStore.actions.setAmazonCookie('');
    await expect(loadRemoteDom('https://read.amazon.com/notebook')).rejects.toBeInstanceOf(
      AmazonSessionError
    );
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('detects the Amazon sign-in page (expired cookie)', async () => {
    mockRequest.mockResolvedValue({ status: 200, text: '<form name="signIn"></form>' });
    await expect(loadRemoteDom('https://read.amazon.com/notebook')).rejects.toThrow(
      /expired or invalid/
    );
  });

  it('treats 403 as a session problem and other 4xx/5xx as plain errors', async () => {
    mockRequest.mockResolvedValueOnce({ status: 403, text: '' });
    await expect(loadRemoteDom('https://x')).rejects.toBeInstanceOf(AmazonSessionError);

    mockRequest.mockResolvedValueOnce({ status: 503, text: '' });
    await expect(loadRemoteDom('https://x')).rejects.toThrow('HTTP 503');
  });
});
