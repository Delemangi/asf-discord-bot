import { type AutocompleteInteraction } from 'discord.js';

import { checkASFPermissions } from './asf.js';
import { getBotNames } from './bots.js';
import { configuration } from './config.js';
import { logger } from './logger.js';

const maxChoices = 25;
const maxChoiceLength = 100;

const getAccounts = async (user: string) => {
  const bots = await getBotNames();

  if (checkASFPermissions(user)) {
    return bots;
  }

  const granted = configuration('ASFPermissions')[user] ?? [];

  // The names cannot be checked if ASF is unavailable.
  if (bots.length === 0) {
    return granted;
  }

  const names = new Set(granted.map((account) => account.toLowerCase()));

  return bots.filter((bot) => names.has(bot.toLowerCase()));
};

// Only the last account of a comma-separated list is completed.
const splitList = (value: string) => {
  const start = value.lastIndexOf(',') + 1;

  return {
    prefix: value.slice(0, start).replaceAll(' ', ''),
    query: value.slice(start),
  };
};

export const getChoices = (
  accounts: string[],
  value: string,
  isList: boolean,
) => {
  const { prefix, query } = isList
    ? splitList(value)
    : { prefix: '', query: value };
  const search = query.trim().toLowerCase();
  const selected = new Set(prefix.toLowerCase().split(','));
  // Overlapping groups can grant the same account more than once.
  const matches = [...new Set(accounts)].filter((account) => {
    const name = account.toLowerCase();

    return name.includes(search) && !selected.has(name);
  });
  const startsWithSearch = (account: string) =>
    account.toLowerCase().startsWith(search);

  return [
    ...matches.filter((account) => startsWithSearch(account)),
    ...matches.filter((account) => !startsWithSearch(account)),
  ]
    .map((account) => `${prefix}${account}`)
    .filter((choice) => choice.length <= maxChoiceLength)
    .slice(0, maxChoices);
};

export const handleAutocomplete = async (
  interaction: AutocompleteInteraction,
) => {
  try {
    const { name, value } = interaction.options.getFocused(true);
    const accounts = await getAccounts(interaction.user.id);
    const choices = getChoices(accounts, value, name === 'accounts');

    await interaction.respond(
      choices.map((choice) => ({ name: choice, value: choice })),
    );
  } catch (error) {
    logger.error(`Failed to autocomplete ${interaction.commandName}: ${error}`);
  }
};
