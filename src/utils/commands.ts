import { Collection } from 'discord.js';
import { readdirSync } from 'node:fs';

import { type Command } from '../types/Command.js';

const commandsDirectory = new URL('../commands/', import.meta.url);
const commands = new Collection<string, Command>();

const refreshCommands = async () => {
  commands.clear();

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- The directory is a fixed path relative to this module.
  await Array.fromAsync(readdirSync(commandsDirectory), async (cmd) => {
    if (!cmd.endsWith('.js') && !cmd.endsWith('.ts')) {
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic command imports are validated by the Command type contract.
    const command: Command = await import(`../commands/${cmd}`);
    commands.set(command.data.name, command);
    return command;
  });
};

export const getCommand = async (command: string) => {
  if (commands.size === 0) {
    await refreshCommands();
  }

  return commands.get(command);
};

export const getCommands = async () => {
  if (commands.size === 0) {
    await refreshCommands();
  }

  return commands;
};
