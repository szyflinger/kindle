// Minimal stand-in for the `obsidian` package (types only, no runtime) used by jest
export const requestUrl = jest.fn();
export const normalizePath = (p: string): string => p.replace(/\/+/g, '/').replace(/^\//, '');
export const Platform = { isMobile: false };
export class Notice {}
export class Modal {}
export class Plugin {}
export class PluginSettingTab {}
export class Setting {}
export const addIcon = jest.fn();
