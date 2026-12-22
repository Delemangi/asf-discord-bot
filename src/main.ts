import { client } from './utils/client.js';
import { configuration } from './utils/config.js';
import { handleInteraction } from './utils/interactions.js';
import { logger } from './utils/logger.js';
import { registerCommands } from './utils/registration.js';
import { validate } from './utils/validation.js';
import { refreshWS, sendASFLogs } from './utils/ws.js';

validate();

client.on('error', (error) => {
  logger.error(`Discord client error: ${error.message}`);
});

client.on('interactionCreate', handleInteraction);

client.once('clientReady', (readyClient) => {
  refreshWS();
  void sendASFLogs();
  void registerCommands(readyClient);

  logger.info('Bot is ready');
});

const shutdown = async (signal: string) => {
  logger.info(`Received ${signal}, shutting down`);

  try {
    await client.destroy();
  } finally {
    // eslint-disable-next-line n/no-process-exit, unicorn/no-process-exit -- The ASF log stream and its timers would otherwise keep the process alive.
    process.exit();
  }
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

try {
  await client.login(configuration('token'));

  logger.info('Bot logged in');
} catch (error) {
  logger.error(`Bot failed to log in: ${error}`);

  process.exitCode = 1;
  await client.destroy();
}
