import { client } from './utils/client.js';
import { configuration } from './utils/config.js';
import { handleInteraction } from './utils/interactions.js';
import { logger } from './utils/logger.js';
import { validate } from './utils/validation.js';
import { initializeWS, sendASFLogs } from './utils/ws.js';

validate();

client.on('error', (error) => {
  logger.error(`Discord client error: ${error.message}`);
});

client.on('interactionCreate', handleInteraction);

client.once('clientReady', () => {
  initializeWS();
  void sendASFLogs();

  logger.info('Bot is ready');
});

try {
  await client.login(configuration('token'));

  logger.info('Bot logged in');
} catch (error) {
  logger.error(`Bot failed to log in: ${error}`);

  process.exitCode = 1;
  await client.destroy();
}
