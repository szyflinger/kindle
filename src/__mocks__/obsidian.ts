// Minimal stand-in for the `obsidian` package (types only, no runtime) used by jest
export const requestUrl = jest.fn();
export const normalizePath = (p: string): string => p.replace(/\/+/g, '/').replace(/^\//, '');
export const Platform = { isMobile: false };
export class Notice {
  static messages: string[] = [];
  constructor(message: string) {
    Notice.messages.push(message);
  }
  setMessage(): this {
    return this;
  }
  hide(): void {
    return;
  }
}
export class Modal {}
export class Plugin {}
export class PluginSettingTab {}
export class Setting {}
export const addIcon = jest.fn();

export class TAbstractFile {
  path = '';
  name = '';
  parent: TFolder | null = null;
}
export class TFile extends TAbstractFile {
  basename = '';
  extension = 'md';
}
export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
}
export class MetadataCache {}
export class Vault {}
