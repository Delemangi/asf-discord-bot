import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from 'discord.js';

import { sendPrivilegedASFRequest } from './asf.js';
import { longReplyToInteraction } from './printing.js';
import { getDescription } from './strings.js';

export const createSimpleASFCommand = (commandName: string) => {
  const data = new SlashCommandBuilder()
    .setName(commandName)
    .setDescription(getDescription(commandName))
    .addStringOption((option) =>
      option
        .setName('accounts')
        .setDescription('Accounts')
        .setRequired(true)
        .setAutocomplete(true),
    );

  const execute = async (interaction: ChatInputCommandInteraction) => {
    const accounts = interaction.options.getString('accounts', true);
    const message = await sendPrivilegedASFRequest(interaction, commandName, {
      args: accounts,
    });

    await longReplyToInteraction(interaction, message);
  };

  return { data, execute };
};
