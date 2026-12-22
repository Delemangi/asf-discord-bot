import { createListASFCommand } from '../utils/commandFactory.js';

export const { data, execute } = createListASFCommand('play', {
  description: 'Apps',
  name: 'apps',
});
