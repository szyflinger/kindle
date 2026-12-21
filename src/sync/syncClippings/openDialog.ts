import { FILE_SEPARATOR } from './parseNotebookHtml';

type DialogResponse = [content: string, canceled: boolean];

/**
 * Lets the user pick "My Clippings.txt" and/or Kindle app "Export notebook" HTML files (several
 * at once) using a standard web file input, which opens the native Files picker on iOS/Android and a file dialog on desktop. Must be called directly
 * from a user gesture (tap), otherwise iOS ignores the click.
 */
export const openDialog = (): Promise<DialogResponse> => {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.html,.htm,text/plain,text/html';
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);

    const done = (result: DialogResponse) => {
      input.remove();
      resolve(result);
    };

    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) {
        done(['', true]);
        return;
      }

      Promise.all(files.map((file) => file.text()))
        .then((contents) => done([contents.join(FILE_SEPARATOR), false]))
        .catch((error) => {
          input.remove();
          reject(error);
        });
    });

    input.addEventListener('cancel', () => done(['', true]));

    input.click();
  });
};
