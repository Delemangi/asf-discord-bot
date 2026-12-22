import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
  type SlashCommandStringOption,
} from 'discord.js';

import { sendPrivilegedASFRequest } from './asf.js';
import { confirmAction } from './confirmation.js';
import { longReplyToInteraction } from './printing.js';
import { getDescription } from './strings.js';

const addAccounts = (option: SlashCommandStringOption) =>
  option
    .setName('accounts')
    .setDescription('Accounts')
    .setRequired(true)
    .setAutocomplete(true);

export const createSimpleASFCommand = (
  commandName: string,
  confirmation?: string,
) => {
  const data = new SlashCommandBuilder()
    .setName(commandName)
    .setDescription(getDescription(commandName))
    .addStringOption((option) => addAccounts(option));

  const execute = async (interaction: ChatInputCommandInteraction) => {
    const accounts = interaction.options.getString('accounts', true);

    if (
      confirmation !== undefined &&
      !(await confirmAction(interaction, confirmation, accounts))
    ) {
      return;
    }

    const message = await sendPrivilegedASFRequest(interaction, commandName, {
      args: accounts,
    });

    await longReplyToInteraction(interaction, message);
  };

  return { data, execute };
};

type ListOption = { description: string; name: string };

// For commands that take a list, such as games or keys, after the accounts.
export const createListASFCommand = (
  commandName: string,
  list: ListOption,
  formatOutput = (output: string) => output,
) => {
  const data = new SlashCommandBuilder()
    .setName(commandName)
    .setDescription(getDescription(commandName))
    .addStringOption((option) => addAccounts(option))
    .addStringOption((option) =>
      option
        .setName(list.name)
        .setDescription(list.description)
        .setRequired(true),
    );

  const execute = async (interaction: ChatInputCommandInteraction) => {
    const accounts = interaction.options.getString('accounts', true);
    const values = interaction.options.getString(list.name, true);
    const output = await sendPrivilegedASFRequest(interaction, commandName, {
      args: `${accounts} ${values}`,
      numberExtraArgs: Infinity,
    });

    await longReplyToInteraction(interaction, formatOutput(output));
  };

  return { data, execute };
};
