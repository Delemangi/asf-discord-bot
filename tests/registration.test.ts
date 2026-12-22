import { ApplicationCommand, SlashCommandBuilder } from 'discord.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadModule } from './load-module.js';

const build = (name: string, description = 'Description') =>
  new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .addStringOption((option) =>
      option
        .setName('accounts')
        .setDescription('Accounts')
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addIntegerOption((option) => option.setName('app').setDescription('App'));

// Discord adds defaults and leaves out options that are not required.
const toRegistered = (data: ReturnType<typeof build>) => {
  const { description, name } = data.toJSON();

  const Constructor = ApplicationCommand as unknown as new (
    client: unknown,
    data: unknown,
  ) => ApplicationCommand;

  /* eslint-disable camelcase -- These are the field names of the Discord API. */
  return new Constructor(
    {},
    {
      contexts: null,
      default_member_permissions: null,
      description,
      dm_permission: true,
      id: '1',
      integration_types: [0],
      name,
      nsfw: false,
      options: [
        {
          autocomplete: true,
          description: 'Accounts',
          name: 'accounts',
          required: true,
          type: 3,
        },
        { description: 'App', name: 'app', type: 4 },
      ],
      type: 1,
      version: '1',
    },
  );
  /* eslint-enable camelcase -- End of the Discord API fields. */
};

test('commands are only registered when they differ from the registered ones', async () => {
  type RegistrationModule = {
    registerCommands: (client: unknown) => Promise<void>;
  };
  const events: string[] = [];
  const local = [build('a'), build('b')].map((data) => ({ data }));
  const { registerCommands } = loadModule(
    'registration',
    {
      './commands.js': { getCommands: () => Promise.resolve(local) },
      './logger.js': {
        logger: {
          error() {
            events.push('error');
          },
          info() {
            events.push('info');
          },
        },
      },
    },
    { JSON },
  ) as RegistrationModule;
  const register = async (
    registered: Array<ReturnType<typeof build>>,
    isOffline = false,
  ) => {
    const commands = registered.map((data) => toRegistered(data));
    await registerCommands({
      application: {
        commands: {
          fetch: () =>
            isOffline
              ? Promise.reject(new Error('offline'))
              : Promise.resolve(
                  Object.assign(commands, { size: commands.length }),
                ),
          set: (definitions: Array<{ name: string }>) => {
            events.push(definitions.map(({ name }) => name).join(','));
            return Promise.resolve();
          },
        },
      },
    });
    return events.splice(0);
  };

  assert.deepEqual(await register([build('b'), build('a')]), []);
  assert.deepEqual(await register([build('a')]), ['a,b', 'info']);
  assert.deepEqual(await register([build('a'), build('b', 'Old')]), [
    'a,b',
    'info',
  ]);
  assert.deepEqual(await register([build('a'), build('b'), build('c')]), [
    'a,b',
    'info',
  ]);
  assert.deepEqual(await register([], true), ['error']);
});
