import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from 'discord.js';

import { clearBotNames } from '../utils/bots.js';
import { configuration, reloadConfig } from '../utils/config.js';
import { logger } from '../utils/logger.js';
import { shortReplyToInteraction } from '../utils/printing.js';
import { getDescription, getString } from '../utils/strings.js';
import { refreshWS } from '../utils/ws.js';

const commandName = 'load';

export const data = new SlashCommandBuilder()
  .setName(commandName)
  .setDescription(getDescription(commandName));

export const execute = async (interaction: ChatInputCommandInteraction) => {
  if (!configuration('admins').includes(interaction.user.id)) {
    await shortReplyToInteraction(
      interaction,
      getString('noCommandPermission'),
    );
    return;
  }

  try {
    await reloadConfig();
  } catch (error) {
    logger.error(`Failed to reload the settings: ${error}`);
    await shortReplyToInteraction(interaction, getString('invalidConfig'));
    return;
  }

  clearBotNames();
  refreshWS();
  await shortReplyToInteraction(interaction, 'Settings have been reloaded.');
};
