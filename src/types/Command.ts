import {
  type ChatInputCommandInteraction,
  type ContextMenuCommandBuilder,
  type ContextMenuCommandInteraction,
  type SlashCommandBuilder,
} from 'discord.js';

export type Command = {
  data: ContextMenuCommandBuilder | SlashCommandBuilder;
  execute: (
    interaction: ChatInputCommandInteraction | ContextMenuCommandInteraction,
  ) => Promise<void>;
};
