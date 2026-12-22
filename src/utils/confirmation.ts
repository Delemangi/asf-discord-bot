import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ChatInputCommandInteraction,
  codeBlock,
  ComponentType,
} from 'discord.js';

import { getString } from './strings.js';

const confirmID = 'confirm';
const cancelID = 'cancel';
const maxDetailsLength = 1_500;

// Kept short, as the command itself must finish before the interaction expires
// after 15 minutes.
const confirmationTimeout = 30_000;

const waitForButton = async (
  interaction: ChatInputCommandInteraction,
  content: string,
) => {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(confirmID)
      .setLabel(getString('confirm'))
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(cancelID)
      .setLabel(getString('cancel'))
      .setStyle(ButtonStyle.Secondary),
  );
  const message = await interaction.editReply({
    allowedMentions: { parse: [] },
    components: [row],
    content,
  });

  try {
    return await message.awaitMessageComponent({
      componentType: ComponentType.Button,
      filter: ({ user }) => user.id === interaction.user.id,
      time: confirmationTimeout,
    });
  } catch {
    // Nobody pressed a button in time.
    return null;
  }
};

// Only the user who ran the command can confirm it.
export const confirmAction = async (
  interaction: ChatInputCommandInteraction,
  description: string,
  details: string,
) => {
  const shownDetails =
    details.length > maxDetailsLength
      ? `${details.slice(0, maxDetailsLength)}...`
      : details;
  const button = await waitForButton(
    interaction,
    `${description}\n${codeBlock(shownDetails)}`,
  );
  const isConfirmed = button?.customId === confirmID;
  const reply = {
    components: [],
    content: getString(isConfirmed ? 'confirmed' : 'cancelled'),
  };

  await (button === null ? interaction.editReply(reply) : button.update(reply));

  return isConfirmed;
};
