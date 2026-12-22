import { createListASFCommand } from '../utils/commandFactory.js';

const lineBreakPattern = /\r?\n/u;

// Accounts are requested one by one, so the overview of ASF is always out of 1.
export const { data, execute } = createListASFCommand(
  'owns',
  { description: 'Games', name: 'games' },
  (output) =>
    output
      .split(lineBreakPattern)
      .filter((line) => !line.includes('bots already own game'))
      .join('\n'),
);
