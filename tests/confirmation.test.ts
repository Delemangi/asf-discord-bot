import * as discord from 'discord.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadModule } from './load-module.js';

const strings = {
  getDescription: (key: string) => key,
  getString: (key: string) => key,
};

const confirm = async (pressed?: string, details = 'a,b') => {
  type Reply = { components: unknown[]; content: string };
  type ConfirmationModule = {
    confirmAction: (
      interaction: unknown,
      description: string,
      details: string,
    ) => Promise<boolean>;
  };
  const { confirmAction } = loadModule('confirmation', {
    './strings.js': strings,
    'discord.js': discord,
  }) as ConfirmationModule;
  const replies: Reply[] = [];
  const reply = (message: Reply) => {
    replies.push(message);
    return Promise.resolve();
  };
  const isConfirmed = await confirmAction(
    {
      editReply: async (message: Reply) => {
        type WaitOptions = { filter: (button: unknown) => boolean };
        await reply(message);
        return {
          awaitMessageComponent: ({ filter }: WaitOptions) => {
            assert.equal(filter({ user: { id: 'owner' } }), true);
            assert.equal(filter({ user: { id: 'other' } }), false);
            return pressed === undefined
              ? Promise.reject(new Error('timeout'))
              : Promise.resolve({ customId: pressed, update: reply });
          },
        };
      },
      user: { id: 'owner' },
    },
    'description',
    details,
  );
  return { isConfirmed, replies };
};

test('only the confirm button of the same user confirms, and the buttons are removed', async () => {
  for (const [pressed, expected] of [
    ['confirm', true],
    ['cancel', false],
    [undefined, false],
  ] as const) {
    const { isConfirmed, replies } = await confirm(pressed);
    const [prompt, result] = replies;
    assert.equal(isConfirmed, expected);
    assert.equal(prompt?.components.length, 1);
    assert.ok(prompt.content.includes('a,b'));
    assert.equal(result?.components.length, 0);
    assert.equal(result.content, expected ? 'confirmed' : 'cancelled');
  }

  const long = await confirm('cancel', 'a,'.repeat(3_000));
  assert.ok((long.replies[0]?.content.length ?? Infinity) <= 2_000);
});

test('commands that affect every item only run after a confirmation', async () => {
  type Execute = (interaction: unknown) => Promise<void>;
  let isConfirmed = false;
  const prompts: string[] = [];
  const requests: string[] = [];
  const confirmation = {
    confirmAction: (
      _interaction: unknown,
      _description: string,
      details: string,
    ) => {
      prompts.push(details);
      return Promise.resolve(isConfirmed);
    },
  };
  const asf = {
    sendPrivilegedASFRequest: (_interaction: unknown, command: string) => {
      requests.push(command);
      return Promise.resolve('');
    },
  };
  const printing = { longReplyToInteraction: () => Promise.resolve() };
  const factory = loadModule('commandFactory', {
    './asf.js': asf,
    './confirmation.js': confirmation,
    './printing.js': printing,
    './strings.js': strings,
    'discord.js': discord,
  }) as {
    createSimpleASFCommand: (
      name: string,
      confirmation?: string,
    ) => { execute: Execute };
  };
  const transfer = loadModule('transfer', {
    '../utils/asf.js': asf,
    '../utils/confirmation.js': confirmation,
    '../utils/printing.js': printing,
    '../utils/strings.js': strings,
    'discord.js': discord,
  }) as { execute: Execute };
  const unpack = factory.createSimpleASFCommand('unpack', 'confirmUnpack');
  const pause = factory.createSimpleASFCommand('pause');
  const run = (execute: Execute, number: null | number = null) =>
    execute({
      options: {
        getInteger: () => number,
        getString: (name: string) => (name === 'target' ? 'main' : 'a,b'),
      },
    });

  await run(unpack.execute);
  await run(transfer.execute);
  assert.deepEqual(prompts, ['a,b', 'To: main\nFrom: a,b']);
  assert.deepEqual(requests, []);

  await run(pause.execute);
  await run(transfer.execute, 753);
  assert.equal(prompts.length, 2);
  assert.deepEqual(requests.splice(0), ['pause', 'transfer^']);

  isConfirmed = true;
  await run(unpack.execute);
  await run(transfer.execute);
  assert.deepEqual(requests, ['unpack', 'transfer']);
});
