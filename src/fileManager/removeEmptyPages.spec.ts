import { ConfirmModal } from '~/components/confirmModal';

import { removeEmptyPages } from './removeEmptyPages';

const note = (pages: string) =>
  `---\nup:\n  - "[[livros.base]]"\nnota:\npage:\n${pages}status:\n---\npages:\ntexto\n`;

const setup = (confirm: boolean) => {
  const notes: Record<string, string> = {
    vazia: note('pages:\n'),
    espaco: note('pages:  \n'),
    cheia: note('pages: 474\n'),
    lista: note('pages:\n  - 10\n'),
    sem: note(''),
  };
  const writeNote = jest.fn((file: { basename: string }, content: string) => {
    notes[file.basename] = content;
    return Promise.resolve();
  });
  const manager = {
    readNote: (file: { basename: string }) => Promise.resolve(notes[file.basename]),
    writeNote,
  };
  jest.spyOn(ConfirmModal.prototype, 'confirm').mockResolvedValue(confirm);
  const files = Object.keys(notes).map((basename) => ({ basename }));
  const run = () => removeEmptyPages({} as never, manager as never, files as never);
  return { notes, writeNote, run };
};

it('removes only the empty pages property, nothing else', async () => {
  const { notes, writeNote, run } = setup(true);
  await run();
  expect(writeNote).toHaveBeenCalledTimes(2);
  expect(notes.vazia).toBe(note(''));
  expect(notes.espaco).toBe(note(''));
  expect(notes.cheia).toBe(note('pages: 474\n'));
  expect(notes.lista).toBe(note('pages:\n  - 10\n'));
});

it('changes nothing when the user cancels', async () => {
  const { writeNote, run } = setup(false);
  await run();
  expect(writeNote).not.toHaveBeenCalled();
});
