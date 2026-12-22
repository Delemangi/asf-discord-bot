import { type ChatInputCommandInteraction, type Interaction } from 'discord.js';

import { getErrorMessage } from './asf.js';
import { handleAutocomplete } from './autocomplete.js';
import { getCommand } from './commands.js';
import { logger } from './logger.js';
import { longReplyToInteraction } from './printing.js';

// Other options may contain CD keys or activation codes, so they are not logged.
const describeInteraction = (interaction: ChatInputCommandInteraction) => {
  const accounts =
    interaction.options.getString('accounts') ??
    interaction.options.getString('account');

  return accounts === null
    ? `/${interaction.commandName}`
    : `/${interaction.commandName} ${accounts}`;
};

export const handleInteraction = async (interaction: Interaction) => {
  if (interaction.isAutocomplete()) {
    await handleAutocomplete(interaction);
    return;
  }

  if (!interaction.isChatInputCommand()) {
    return;
  }

  const command = await getCommand(interaction.commandName);

  if (command === undefined) {
    logger.error(`No command found for ${interaction.commandName}`);
    return;
  }

  const description = describeInteraction(interaction);

  logger.info(
    interaction.channel?.isDMBased()
      ? `${interaction.user.tag}: ${description} [DM]`
      : `${interaction.user.tag}: ${description} [${interaction.guild?.name}]`,
  );

  try {
    await interaction.deferReply();
    await command.execute(interaction);
  } catch (error) {
    logger.error(
      `Failed to handle chat input interaction ${description}: ${error}`,
    );

    try {
      await longReplyToInteraction(interaction, getErrorMessage(error));
    } catch (replyError) {
      logger.error(
        `Failed to send the error reply for interaction ${interaction.id}: ${replyError}`,
      );
    }
  }
};
