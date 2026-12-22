import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from 'discord.js';

import { sendPrivilegedASFRequest } from '../utils/asf.js';
import { confirmAction } from '../utils/confirmation.js';
import { longReplyToInteraction } from '../utils/printing.js';
import { getDescription, getString } from '../utils/strings.js';

const commandName = 'transfer';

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
    option
      .setName('target')
      .setDescription('Target account')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addIntegerOption((option) =>
    option.setName('app').setDescription('App, requires a context'),
  )
  .addIntegerOption((option) =>
    option.setName('context').setDescription('Context, requires an app'),
  );

export const execute = async (interaction: ChatInputCommandInteraction) => {
  const accounts = interaction.options.getString('accounts', true);
  const target = interaction.options.getString('target', true);
  const app = interaction.options.getInteger('app');
  const context = interaction.options.getInteger('context');

  if ((app === null) !== (context === null)) {
    await longReplyToInteraction(interaction, getString('appWithoutContext'));
    return;
  }

  if (
    app === null &&
    !(await confirmAction(
      interaction,
      getString('confirmTransfer'),
      `To: ${target}\nFrom: ${accounts}`,
    ))
  ) {
    return;
  }

  const message =
    app === null
      ? await sendPrivilegedASFRequest(interaction, 'transfer', {
          args: accounts,
          target,
        })
      : await sendPrivilegedASFRequest(interaction, 'transfer^', {
          args: `${accounts} ${app} ${context}`,
          numberExtraArgs: 2,
          target,
        });

  await longReplyToInteraction(interaction, message);
};
