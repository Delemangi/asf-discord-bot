import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from 'discord.js';

import { checkASFPermissions, sendASFRequest } from '../utils/asf.js';
import { getBotNames } from '../utils/bots.js';
import { longReplyToInteraction } from '../utils/printing.js';
import { getDescription } from '../utils/strings.js';

const commandName = 'oa';
const lineBreakPattern = /\r?\n/u;
const botNamePattern = /^<(?<bot>[^>]+)>/u;
const gamePattern = /(?<id>(?:app|sub)\/\d+)(?: \| (?<name>.+))?$/u;

const parseOutput = (user: string, output: string) => {
  type Game = { bots: string[]; name: string | undefined };
  const checked = new Set<string>();
  const games = new Map<string, Game>();

  for (const line of output.split(lineBreakPattern)) {
    const bot = botNamePattern.exec(line)?.groups?.['bot'];

    // The overview of ASF also counts accounts that the user may not access.
    if (bot === undefined || bot === 'ASF' || !checkASFPermissions(user, bot)) {
      continue;
    }

    if (line.includes('Not owned yet')) {
      checked.add(bot);
      continue;
    }

    const { id, name } = gamePattern.exec(line)?.groups ?? {};

    if (id === undefined) {
      continue;
    }

    // ASF only knows the name if the games of the account are cached.
    const game = games.getOrInsert(id, { bots: [], name: undefined });

    game.bots.push(bot);
    game.name ??= name;
    checked.add(bot);
  }

  return { checked, games };
};

export const data = new SlashCommandBuilder()
  .setName(commandName)
  .setDescription(getDescription(commandName))
  .addStringOption((option) =>
    option.setName('game').setDescription('Game').setRequired(true),
  );

export const execute = async (interaction: ChatInputCommandInteraction) => {
  const game = interaction.options.getString('game', true);
  const user = interaction.user.id;
  const output = await sendASFRequest(interaction, commandName, game);
  const { checked, games } = parseOutput(user, output);
  const bots = await getBotNames();
  const unchecked = bots.filter(
    (bot) => checkASFPermissions(user, bot) && !checked.has(bot),
  ).length;
  const message: string[] = [];
  let matches = 0;

  for (const [id, { bots: owners, name }] of games) {
    const title = name === undefined ? id : `${id} | ${name}`;

    matches += owners.length;
    message.push(`${title} (${owners.length})`, owners.join(', '), '');
  }

  message.push(`<ASF> Found ${matches > 0 ? matches : 'no'} matches.`);

  if (unchecked > 0) {
    message.push(
      `<ASF> Accounts that are offline and were not checked: ${unchecked}.`,
    );
  }

  await longReplyToInteraction(interaction, message.join('\n'));
};
