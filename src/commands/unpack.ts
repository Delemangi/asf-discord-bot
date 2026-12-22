import { createSimpleASFCommand } from '../utils/commandFactory.js';
import { getString } from '../utils/strings.js';

export const { data, execute } = createSimpleASFCommand(
  'unpack',
  getString('confirmUnpack'),
);
