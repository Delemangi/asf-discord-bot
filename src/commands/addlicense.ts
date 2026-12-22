import { createListASFCommand } from '../utils/commandFactory.js';

export const { data, execute } = createListASFCommand(
  'addlicense',
  { description: 'Apps', name: 'apps' },
  (output) =>
    output
      .split('\n')
      .filter((line) => line.length > 2)
      .join('\n'),
);
