import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from 'discord.js';

import { sendPrivilegedASFRequest } from '../utils/asf.js';
import { longReplyToInteraction } from '../utils/printing.js';
import { getDescription } from '../utils/strings.js';

const commandName = 'owns';
const lineBreakPattern = /\r?\n/u;

export const data = new SlashCommandBuilder()
  .setName(commandName)
  .setDescription(getDescription(commandName))
  .addStringOption((option) =>
    option
      .setName('accounts')
      .setDescription('Accounts')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((option) =>
    option.setName('games').setDescription('Games').setRequired(true),
  );

export const execute = async (interaction: ChatInputCommandInteraction) => {
  const accounts = interaction.options.getString('accounts', true);
  const games = interaction.options.getString('games', true);
  const output = await sendPrivilegedASFRequest(interaction, commandName, {
    args: `${accounts} ${games}`,
    numberExtraArgs: Infinity,
  });

  // Accounts are requested one by one, so the overview of ASF is always out of 1.
  const message = output
    .split(lineBreakPattern)
    .filter((line) => !line.includes('bots already own game'))
    .join('\n');

  await longReplyToInteraction(interaction, message);
};
