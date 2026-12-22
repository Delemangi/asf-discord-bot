import {
  type ApplicationCommand,
  type ApplicationCommandData,
  type Client,
  type RESTPostAPIApplicationCommandsJSONBody,
} from 'discord.js';

import { getCommands } from './commands.js';
import { logger } from './logger.js';

const isSameCommand = (
  registered: ApplicationCommand,
  definition: RESTPostAPIApplicationCommandsJSONBody,
) => {
  // Fields that are set to undefined would count as a difference.
  // eslint-disable-next-line unicorn/prefer-structured-clone -- Only JSON drops the undefined fields.
  const command = JSON.parse(
    JSON.stringify(definition),
  ) as ApplicationCommandData;

  // Discord fills in the integration types if they are not set.
  return registered.equals(
    { integrationTypes: registered.integrationTypes ?? [], ...command },
    true,
  );
};

// Only registers the commands if they differ from the ones Discord knows.
export const registerCommands = async (client: Client<true>) => {
  try {
    const commands = await getCommands();
    const definitions = commands.map(({ data }) => data.toJSON());
    const registered = await client.application.commands.fetch();
    const isUpToDate =
      registered.size === definitions.length &&
      definitions.every((definition) =>
        registered.some((command) => isSameCommand(command, definition)),
      );

    if (isUpToDate) {
      return;
    }

    await client.application.commands.set(definitions);
    logger.info(`Registered ${definitions.length} commands`);
  } catch (error) {
    logger.error(`Failed to register the commands: ${error}`);
  }
};
