import { settingsStore } from '~/store';

/** There is no embedded browser session anymore: signing out just forgets the cookie. */
const clearSessionData = (): Promise<boolean> => {
  settingsStore.actions.logout();
  return Promise.resolve(true);
};

export default clearSessionData;
