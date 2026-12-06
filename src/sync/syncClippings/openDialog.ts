type DialogResponse = [content: string, canceled: boolean];

/**
 * Lets the user pick "My Clippings.txt" using a standard web file input, which opens the
 * native Files picker on iOS/Android and a file dialog on desktop. Must be called directly
 * from a user gesture (tap), otherwise iOS ignores the click.
 */
export const openDialog = (): Promise<DialogResponse> => {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,text/plain';
    input.style.display = 'none';
    document.body.appendChild(input);

    const done = (result: DialogResponse) => {
      input.remove();
      resolve(result);
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        done(['', true]);
        return;
      }

      file
        .text()
        .then((content) => done([content, false]))
        .catch(() => done(['', true]));
    });

    input.addEventListener('cancel', () => done(['', true]));

    input.click();
  });
};
