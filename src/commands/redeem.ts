import { createListASFCommand } from '../utils/commandFactory.js';

export const { data, execute } = createListASFCommand('redeem', {
  description: 'Keys',
  name: 'keys',
});
