import { ApplicationCommandOptionType, SlashCommandBuilder } from 'discord.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';

import { asfResponseSchema } from '../src/types/AsfResponse.js';
import { botsResponseSchema } from '../src/types/BotsResponse.js';
import { ASFProtocolPattern, configSchema } from '../src/types/Config.js';

const sources = {
  asf: readFileSync('src/utils/asf.ts', 'utf8'),
  autocomplete: readFileSync('src/utils/autocomplete.ts', 'utf8'),
  bots: readFileSync('src/utils/bots.ts', 'utf8'),
  commandFactory: readFileSync('src/utils/commandFactory.ts', 'utf8'),
  config: readFileSync('src/utils/config.ts', 'utf8'),
  interactions: readFileSync('src/utils/interactions.ts', 'utf8'),
  load: readFileSync('src/commands/load.ts', 'utf8'),
  oa: readFileSync('src/commands/oa.ts', 'utf8'),
  owns: readFileSync('src/commands/owns.ts', 'utf8'),
  printing: readFileSync('src/utils/printing.ts', 'utf8'),
  transfer: readFileSync('src/commands/transfer.ts', 'utf8'),
  ws: readFileSync('src/utils/ws.ts', 'utf8'),
};

// Evaluate the real module with explicit boundary replacements: no config,
// credentials, Discord client, network connection, or real timer is loaded.
const loadModule = (
  file: keyof typeof sources,
  mocks: Record<string, unknown>,
  globals: Record<string, unknown> = {},
): unknown => {
  const exports = {};
  const { outputText } = ts.transpileModule(sources[file], {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
    },
  });
  // eslint-disable-next-line sonarjs/code-eval -- Only fixed local source files above are evaluated, with all external boundaries mocked.
  runInNewContext(outputText, {
    Array,
    exports,
    Promise,
    require: (id: string) => {
      assert.ok(Object.hasOwn(mocks, id), `Unexpected import: ${id}`);
      return mocks[id];
    },
    ...globals,
  });
  return exports;
};

test('split replies and logs are sequential; first replies honor deferral and failures stop delivery', async () => {
  type Interaction = {
    deferred: boolean;
    editReply: (text: string) => Promise<void>;
    followUp: (text: string) => Promise<void>;
    reply: (text: string) => Promise<void>;
  };
  const events: Array<{ kind: string; text: string }> = [];
  let active = 0;
  const send = (kind: string) => async (text: string) => {
    assert.equal(active, 0, 'Sends must not overlap');
    active++;
    events.push({ kind, text });
    await Promise.resolve();
    active--;
  };
  type PrintingModule = {
    longReplyToInteraction: (
      interaction: Interaction,
      message: string,
    ) => Promise<void>;
    printLog: (channel: string, message: string) => Promise<void>;
  };
  const printing = loadModule('printing', {
    './client.js': {
      getChannel: () => ({ isSendable: () => true, send: send('log') }),
    },
    './logger.js': { logger: { warn() {} } },
    './strings.js': { getString: (key: string) => key },
    'discord.js': {
      codeBlock: (...args: string[]) => args.at(-1),
      inlineCode: (text: string) => text,
    },
  }) as PrintingModule;
  const interaction: Interaction = {
    deferred: true,
    editReply: send('edit'),
    followUp: send('follow'),
    reply: send('reply'),
  };
  const message = 'a'.repeat(1_950) + 'b'.repeat(1_950) + 'c'.repeat(100);
  await printing.longReplyToInteraction(interaction, message);
  assert.deepEqual(
    events.map(({ kind, text }) => [kind, text.length]),
    [
      ['edit', 1_950],
      ['follow', 1_950],
      ['follow', 100],
    ],
  );
  assert.equal(events.map(({ text }) => text).join(''), message);

  events.length = 0;
  interaction.deferred = false;
  await printing.longReplyToInteraction(interaction, '');
  assert.deepEqual(events, [{ kind: 'reply', text: 'emptyMessage' }]);

  events.length = 0;
  await printing.printLog('offline', message);
  assert.deepEqual(
    events.map(({ kind }) => kind),
    ['log', 'log', 'log'],
  );
  assert.equal(events.map(({ text }) => text).join(''), message);

  events.length = 0;
  interaction.reply = async () => {
    await Promise.resolve();
    throw new Error('stop');
  };
  await assert.rejects(printing.longReplyToInteraction(interaction, message), {
    message: 'stop',
  });
  assert.deepEqual(events, [], 'No follow-up may run after a failed reply');
});

test('ASF requests preserve account order, permissions, empty-account skipping, and per-account errors', async () => {
  const requests: string[] = [];
  let active = 0;
  const logs: string[] = [];
  let now = 0;
  let requestDuration = 0;
  let bodyFailure: Error | undefined;
  let failure: Error | undefined;
  type AsfModule = {
    getErrorMessage: (error: unknown) => string;
    sendASFRequest: (
      interaction: unknown,
      command: string,
      args: string,
    ) => Promise<string>;
    sendPrivilegedASFRequest: (
      interaction: { user: { id: string } },
      command: string,
      options: { args: string; numberExtraArgs?: number; target?: string },
    ) => Promise<string>;
  };
  const asf = loadModule(
    'asf',
    {
      '../types/AsfResponse.js': {
        asfResponseSchema: { parse: (value: unknown) => value },
      },
      './config.js': {
        configuration: (key: string) =>
          key === 'ASFPermissions' ? { user: ['a', 'b', 'Main'] } : 'unused',
        getASFURL: () => 'offline',
      },
      './logger.js': {
        logger: {
          error: (message: string) => {
            logs.push(message);
          },
        },
      },
      './strings.js': { getString: (key: string) => key },
      'node:util': { inspect },
    },
    {
      AbortSignal,
      Date: { now: () => now },
      Error,
      fetch: async (_url: string, options: { body: string }) => {
        assert.equal(active, 0, 'Requests must not overlap');
        active++;
        const { Command: command } = JSON.parse(options.body) as {
          Command: string;
        };
        requests.push(command);
        now += requestDuration;
        await Promise.resolve();
        active--;
        if (failure !== undefined && command.includes(' a')) {
          throw failure;
        }
        return {
          json: () =>
            bodyFailure === undefined
              ? Promise.resolve({ Result: command })
              : Promise.reject(bodyFailure),
          ok: true,
        };
      },
    },
  ) as AsfModule;
  const interaction = { user: { id: 'user' } };
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'status', {
      args: 'a,,denied,b',
    }),
    'status a\n<denied> noBotPermission\nstatus b',
  );
  assert.deepEqual(requests, ['status a', 'status b']);
  requests.length = 0;
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'status', {
      args: 'MAIN',
    }),
    'status Main',
    'ASF must receive the configured spelling',
  );
  failure = new Error('fetch failed', { cause: new Error('ECONNREFUSED') });
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'redeem', {
      args: 'a,b SECRET-KEY',
      numberExtraArgs: 1,
    }),
    '<a> asfUnreachable\nredeem b SECRET-KEY',
  );
  assert.deepEqual(requests, [
    'status Main',
    'redeem a SECRET-KEY',
    'redeem b SECRET-KEY',
  ]);
  assert.ok(logs.some((line) => line.includes('ECONNREFUSED')));
  assert.ok(logs.every((line) => !line.includes('SECRET-KEY')));

  failure = new DOMException('timed out', 'TimeoutError');
  await assert.rejects(
    asf.sendASFRequest(interaction, 'oa', 'a'),
    (error: unknown) => asf.getErrorMessage(error) === 'asfTimeout',
  );
  assert.equal(asf.getErrorMessage(new Error('internal detail')), 'error');

  failure = undefined;
  bodyFailure = new DOMException('timed out', 'TimeoutError');
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'status', { args: 'a' }),
    '<a> asfTimeout',
    'A stalled response body is a timeout too',
  );
  bodyFailure = new SyntaxError('invalid JSON');
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'status', { args: 'a' }),
    '<a> error',
  );

  bodyFailure = undefined;
  requestDuration = 12 * 60_000;
  assert.equal(
    await asf.sendPrivilegedASFRequest(interaction, 'status', { args: 'a,b' }),
    'status a\n<b> notAttempted',
    'No request may start too late for its reply to be delivered',
  );
});

test('ASF rejections, error messages, and empty results are reported to the user', async () => {
  const logs: string[] = [];
  let requests = 0;
  let response = new Response();
  type AsfModule = {
    executeASFCommand: (
      interaction: unknown,
      command: string,
      args: string[],
    ) => Promise<string>;
    sendPrivilegedASFRequest: (
      interaction: unknown,
      command: string,
      options: { args: string },
    ) => Promise<string>;
  };
  const { executeASFCommand, sendPrivilegedASFRequest } = loadModule(
    'asf',
    {
      '../types/AsfResponse.js': { asfResponseSchema },
      './config.js': {
        configuration: (key: string) =>
          key === 'ASFPermissions' ? { user: ['[all]'] } : 'unused',
        getASFURL: () => 'offline',
      },
      './logger.js': {
        logger: {
          error: (message: string) => {
            logs.push(message);
          },
        },
      },
      './strings.js': { getString: (key: string) => key },
      'node:util': { inspect },
    },
    {
      AbortSignal,
      Error,
      fetch: () => {
        requests++;
        return Promise.resolve(response);
      },
    },
  ) as AsfModule;
  const interaction = { user: { id: 'user' } };
  const send = (body: string, status: number) => {
    response = new Response(body, { status });
    return sendPrivilegedASFRequest(interaction, 'status', { args: 'a' });
  };

  assert.equal(await send('', 401), '<a> asfRejected');
  assert.equal(await send('{"StatusCode":403}', 403), '<a> asfRejected');
  assert.equal(
    await send('{"Message":"No bots are defined!","Success":false}', 400),
    '<a> No bots are defined!',
  );
  assert.equal(await send('{"Message":"","Success":false}', 400), '<a> error');
  assert.equal(await send('<html>', 502), '<a> error');
  assert.ok(logs.at(-1)?.includes('502'));

  requests = 0;
  response = new Response('', { status: 401 });
  assert.equal(
    await sendPrivilegedASFRequest(interaction, 'status', { args: 'a,b,c' }),
    '<a> asfRejected\n<b> notAttemptedRejected\n<c> notAttemptedRejected',
  );
  assert.equal(requests, 1, 'A rejected batch must not cause a lockout');

  const empty = '{"Message":"Failed!","Result":null,"Success":false}';
  assert.equal(await send(empty, 200), '<a> asfNoResult');
  response = new Response(empty);
  assert.equal(
    await executeASFCommand(interaction, 'oa', ['game']),
    'asfNoResult',
  );
});

test('transfer targets are checked against current permissions for every request', async () => {
  const requests: string[] = [];
  const permissions = { user: ['a', 'b', 'Main Bot'] };
  type AsfModule = {
    sendPrivilegedASFRequest: (
      interaction: { user: { id: string } },
      command: string,
      options: { args: string; numberExtraArgs: number; target: string },
    ) => Promise<string>;
  };
  const { sendPrivilegedASFRequest } = loadModule(
    'asf',
    {
      '../types/AsfResponse.js': {
        asfResponseSchema: { parse: (value: unknown) => value },
      },
      './config.js': {
        configuration: (key: string) =>
          key === 'ASFPermissions' ? permissions : 'unused',
        getASFURL: () => 'offline',
      },
      './logger.js': { logger: { error() {} } },
      './strings.js': { getString: (key: string) => key },
      'node:util': { inspect },
    },
    {
      AbortSignal,
      fetch: (_url: string, options: { body: string }) => {
        const { Command: command } = JSON.parse(options.body) as {
          Command: string;
        };
        requests.push(command);
        permissions.user = ['a', 'b'];
        return Promise.resolve({
          json: () => Promise.resolve({ Result: 'sent' }),
          ok: true,
        });
      },
    },
  ) as AsfModule;
  assert.equal(
    await sendPrivilegedASFRequest({ user: { id: 'user' } }, 'transfer^', {
      args: 'a,b 753 6',
      numberExtraArgs: 2,
      target: 'main bot',
    }),
    'sent\n<main bot> noBotPermission',
  );
  assert.deepEqual(requests, ['transfer^ a 753 6 Main Bot']);
});

test('websocket pump drains batches sequentially, isolates channel failures, and retains delays', async () => {
  const events: string[] = [];
  const handlers = new Map<string, (value: unknown) => void>();
  const emit = (name: string, value: unknown) => {
    const handler = handlers.get(name);
    assert.ok(handler, `Missing websocket handler: ${name}`);
    handler(value);
  };
  const errors: string[] = [];
  const stop = new Error('stop after two batches');
  let delays = 0;
  let password = 'old';
  let channels = ['first', 'second'];
  const sockets: Array<{ readyState: number }> = [];
  let connections = 0;
  let terminated = 0;
  const terminate = () => {
    terminated++;
  };
  type WsModule = {
    refreshWS: () => void;
    sendASFLogs: () => Promise<void>;
  };
  const ws = loadModule(
    'ws',
    {
      '../types/AsfResponse.js': {
        asfResponseSchema: { parse: (value: unknown) => value },
      },
      './config.js': {
        configuration: (key: string) =>
          key === 'ASFLogChannels' ? channels : password,
        getASFURL: () => 'offline',
      },
      './logger.js': {
        logger: {
          error: (message: string) => {
            events.push('error');
            errors.push(message);
          },
        },
      },
      './printing.js': {
        printLog: async (channel: string, logs: string) => {
          events.push(`${channel}:${logs}`);
          await Promise.resolve();
          if (channel === 'first') {
            throw new Error('channel failure');
          }
        },
      },
      'node:timers/promises': {
        setTimeout: async (ms: number) => {
          events.push(`delay:${ms}`);
          delays++;
          if (delays === 2) {
            throw stop;
          }
          emit('message', Buffer.from('{"Result":"next"}'));
          await Promise.resolve();
        },
      },
      'node:util': { inspect },
      ws: {
        WebSocket: class {
          static readonly CLOSED = 3;

          readyState = 1;

          terminate = terminate;

          constructor() {
            connections++;
            sockets.push(this);
          }

          on(name: string, handler: (value: unknown) => void) {
            handlers.set(name, handler);
            return this;
          }
        },
      },
    },
    {
      Buffer,
      clearTimeout() {},
      Error,
      setTimeout: (_callback: unknown, ms: number) => {
        events.push(`reconnect:${ms}`);
      },
    },
  ) as WsModule;
  ws.refreshWS();
  emit('message', Buffer.from('{"Result":"initial"}'));
  emit('close', 1_000);
  await assert.rejects(ws.sendASFLogs(), (error: unknown) => error === stop);
  assert.deepEqual(events, [
    'error',
    'reconnect:10000',
    'first:initial',
    'error',
    'second:initial',
    'delay:5000',
    'first:next',
    'error',
    'second:next',
    'delay:5000',
  ]);

  errors.length = 0;
  assert.doesNotThrow(() => {
    emit('message', Buffer.from('not json'));
  });
  emit('error', new Error('Unexpected server response: 401'));
  assert.ok(errors[0]?.includes('invalid WS message'));
  assert.ok(errors[1]?.includes('Unexpected server response: 401'));

  ws.refreshWS();
  assert.equal(connections, 1, 'Unchanged settings must keep the connection');
  const closePrevious = handlers.get('close');
  password = 'new';
  ws.refreshWS();
  assert.deepEqual([connections, terminated], [2, 1]);
  events.length = 0;
  closePrevious?.(1_006);
  assert.deepEqual(events, [], 'A replaced connection must not reconnect');

  emit('error', new Error('Unexpected server response: 401'));
  emit('close', 1_006);
  assert.deepEqual(
    events,
    ['error', 'error', 'reconnect:1800000'],
    'A rejected password must not be retried until ASF blocks the bot',
  );
  const current = sockets.at(-1);
  assert.ok(current);
  current.readyState = 3;
  ws.refreshWS();
  assert.equal(connections, 3, 'A reload must retry a closed connection');

  channels = [];
  ws.refreshWS();
  assert.deepEqual([connections, terminated], [3, 3]);
  events.length = 0;
  handlers.get('close')?.(1_006);
  ws.refreshWS();
  assert.equal(connections, 3, 'No channels means no connection');
  assert.deepEqual(events, []);
});

test('a failed error reply is contained and the original error is logged first', async () => {
  const errors: string[] = [];
  type InteractionsModule = {
    handleInteraction: (interaction: unknown) => Promise<void>;
  };
  const infos: string[] = [];
  const { handleInteraction } = loadModule('interactions', {
    './asf.js': { getErrorMessage: () => 'error' },
    './autocomplete.js': {},
    './commands.js': { getCommand: () => Promise.resolve({}) },
    './logger.js': {
      logger: {
        error: (message: string) => {
          errors.push(message);
        },
        info: (message: string) => {
          infos.push(message);
        },
      },
    },
    './printing.js': {
      longReplyToInteraction: () => Promise.reject(new Error('reply failed')),
    },
  }) as InteractionsModule;
  const options: Record<string, string> = { accounts: 'a,b', keys: 'SECRET' };
  await handleInteraction({
    commandName: 'redeem',
    deferReply: () => Promise.reject(new Error('Unknown interaction')),
    isAutocomplete: () => false,
    isChatInputCommand: () => true,
    options: { getString: (name: string) => options[name] ?? null },
    toString: () => '/redeem accounts:a,b keys:SECRET',
    user: { tag: 'user' },
  });
  assert.equal(errors.length, 2);
  assert.ok(infos[0]?.includes('/redeem a,b'));
  assert.ok([...infos, ...errors].every((line) => !line.includes('SECRET')));
  assert.ok(errors[0]?.includes('Unknown interaction'));
  assert.ok(errors[1]?.includes('reply failed'));
});

const loadURLs = (address: string) => {
  type ConfigModule = {
    getASFURL: (protocol: 'http' | 'ws', endpoint: string) => string;
  };
  const { getASFURL } = loadModule('config', {
    '../types/Config.js': { ASFProtocolPattern, configSchema },
    'node:fs': {
      readFileSync: (path: string) =>
        path.endsWith('config.json') ? JSON.stringify({ ASF: address }) : '{}',
    },
    'node:fs/promises': {},
    zod: { z },
  }) as ConfigModule;
  return [getASFURL('http', '/api'), getASFURL('ws', '/api')];
};

test('ASF URLs keep the configured transport security', () => {
  /* eslint-disable sonarjs/no-clear-text-protocols -- Plain and secure schemes are the behavior under test. */
  const plain = ['http://asf:1242/api', 'ws://asf:1242/api'];
  const secure = ['https://asf:1242/api', 'wss://asf:1242/api'];
  assert.deepEqual(loadURLs('asf:1242'), plain);
  assert.deepEqual(loadURLs('http://asf:1242'), plain);
  assert.deepEqual(loadURLs('ws://asf:1242'), plain);
  assert.deepEqual(loadURLs('https://asf:1242'), secure);
  assert.deepEqual(loadURLs('wss://asf:1242'), secure);
  assert.deepEqual(loadURLs('HTTPS://asf:1242'), secure);
  /* eslint-enable sonarjs/no-clear-text-protocols -- End of the scheme assertions. */
});

const invalidAddressPattern = /Invalid ASF address/u;

test('invalid ASF addresses are rejected', () => {
  for (const address of [
    '',
    'https://',
    'asf:port',
    'asf:1242#a',
    '/asf',
    'asf?a',
    'user:password@asf',
    'file://asf',
    'https://https://asf',
    'https:/asf',
  ]) {
    assert.throws(() => loadURLs(address), invalidAddressPattern, address);
  }

  for (const address of ['asf', '127.0.0.1:1242', '[::1]:1242', 'asf/path']) {
    assert.equal(loadURLs(address).length, 2);
  }
});

test('load keeps the connection and explains when the settings are invalid', async () => {
  const events: string[] = [];
  const record = (event: string) => {
    events.push(event);
  };
  let isInvalid = true;
  type LoadModule = { execute: (interaction: unknown) => Promise<void> };
  const { execute } = loadModule('load', {
    '../utils/bots.js': {
      clearBotNames: () => {
        record('clear');
      },
    },
    '../utils/config.js': {
      configuration: () => ['admin'],
      reloadConfig: () =>
        isInvalid ? Promise.reject(new Error('invalid')) : Promise.resolve(),
    },
    '../utils/logger.js': {
      logger: {
        error: () => {
          record('log');
        },
      },
    },
    '../utils/printing.js': {
      shortReplyToInteraction: (_interaction: unknown, message: string) => {
        events.push(message);
        return Promise.resolve();
      },
    },
    '../utils/strings.js': {
      getDescription: (key: string) => key,
      getString: (key: string) => key,
    },
    '../utils/ws.js': {
      refreshWS: () => {
        record('refresh');
      },
    },
    'discord.js': { SlashCommandBuilder },
  }) as LoadModule;
  await execute({ user: { id: 'admin' } });
  assert.deepEqual(events.splice(0), ['log', 'invalidConfig']);
  isInvalid = false;
  await execute({ user: { id: 'admin' } });
  assert.deepEqual(events, [
    'clear',
    'refresh',
    'Settings have been reloaded.',
  ]);
});

test('transfer accepts a bot name and passes it on as the checked target', async () => {
  const requests: unknown[] = [];
  const replies: string[] = [];
  type TransferModule = {
    data: SlashCommandBuilder;
    execute: (interaction: unknown) => Promise<void>;
  };
  const { data, execute } = loadModule('transfer', {
    '../utils/asf.js': {
      sendPrivilegedASFRequest: (
        _interaction: unknown,
        command: string,
        options: { args: string; numberExtraArgs?: number; target: string },
      ) => {
        requests.push([
          command,
          options.args,
          options.numberExtraArgs,
          options.target,
        ]);
        return Promise.resolve('');
      },
    },
    '../utils/printing.js': {
      longReplyToInteraction: (_interaction: unknown, message: string) => {
        replies.push(message);
        return Promise.resolve();
      },
    },
    '../utils/strings.js': {
      getDescription: (key: string) => key,
      getString: (key: string) => key,
    },
    'discord.js': { SlashCommandBuilder },
  }) as TransferModule;
  assert.deepEqual(
    data
      .toJSON()
      .options?.map(({ name, required, type }) => [name, required, type]),
    [
      ['accounts', true, ApplicationCommandOptionType.String],
      ['target', true, ApplicationCommandOptionType.String],
      ['app', false, ApplicationCommandOptionType.Integer],
      ['context', false, ApplicationCommandOptionType.Integer],
    ],
  );
  const transfer = (app: null | number, context: null | number) =>
    execute({
      options: {
        getInteger: (name: string) => (name === 'app' ? app : context),
        getString: (name: string) => (name === 'target' ? 'main' : 'a,b'),
      },
    });
  await transfer(753, 6);
  await transfer(null, null);
  assert.deepEqual(requests, [
    ['transfer^', 'a,b 753 6', 2, 'main'],
    ['transfer', 'a,b', undefined, 'main'],
  ]);
  replies.length = 0;
  await transfer(753, null);
  await transfer(null, 6);
  assert.deepEqual(replies, ['appWithoutContext', 'appWithoutContext']);
  assert.equal(requests.length, 2, 'Incomplete input must not send anything');
});

test('owns forwards every game and drops the per-request overview', async () => {
  const replies: string[] = [];
  const requests: unknown[] = [];
  type OwnsModule = { execute: (interaction: unknown) => Promise<void> };
  const commandFactory = loadModule('commandFactory', {
    './asf.js': {
      sendPrivilegedASFRequest: (
        _interaction: unknown,
        command: string,
        options: { args: string },
      ) => {
        requests.push([command, options.args]);
        return Promise.resolve(
          '<a> Owned already: app/10 | Game\r\n<ASF> 1/1 bots already own game app/10 | Game.\n<b> Not owned yet: app/10',
        );
      },
    },
    './printing.js': {
      longReplyToInteraction: (_interaction: unknown, message: string) => {
        replies.push(message);
        return Promise.resolve();
      },
    },
    './strings.js': { getDescription: (key: string) => key },
    'discord.js': { SlashCommandBuilder },
  });
  const { execute } = loadModule('owns', {
    '../utils/commandFactory.js': commandFactory,
  }) as OwnsModule;
  await execute({
    options: {
      getString: (name: string) => (name === 'games' ? 'Some Game' : 'a,b'),
    },
  });
  assert.deepEqual(requests, [['owns', 'a,b Some Game']]);
  assert.deepEqual(replies, [
    '<a> Owned already: app/10 | Game\n<b> Not owned yet: app/10',
  ]);
});

test('autocomplete only suggests accounts the user may access', async () => {
  let botRequests = 0;
  type AutocompleteModule = {
    getChoices: (
      accounts: string[],
      value: string,
      isList: boolean,
    ) => string[];
    handleAutocomplete: (interaction: unknown) => Promise<void>;
  };
  const { getChoices, handleAutocomplete } = loadModule(
    'autocomplete',
    {
      './asf.js': { checkASFPermissions: (user: string) => user === 'admin' },
      './bots.js': {
        getBotNames: () => {
          botRequests++;
          return Promise.resolve(['alpha', 'Beta', 'gamma']);
        },
      },
      './config.js': { configuration: () => ({ limited: ['Beta', 'Beta'] }) },
      './logger.js': { logger: { error() {} } },
    },
    { Set },
  ) as AutocompleteModule;
  const suggest = async (user: string, name: string, value: string) => {
    let choices: Array<{ value: string }> = [];
    await handleAutocomplete({
      options: { getFocused: () => ({ name, value }) },
      respond: (response: Array<{ value: string }>) => {
        choices = response;
        return Promise.resolve();
      },
      user: { id: user },
    });
    return Array.from(choices, (choice) => choice.value);
  };

  assert.deepEqual(await suggest('limited', 'accounts', ''), ['Beta']);
  assert.deepEqual(await suggest('stranger', 'accounts', ''), []);
  assert.equal(botRequests, 0, 'Limited users must not see the full bot list');
  assert.deepEqual(await suggest('admin', 'accounts', 'BE'), ['Beta']);
  assert.deepEqual(await suggest('admin', 'accounts', 'beta, a'), [
    'beta,alpha',
    'beta,gamma',
  ]);
  assert.deepEqual(await suggest('admin', 'target', 'alpha,'), []);

  const many = Array.from({ length: 40 }, (_, index) => `bot${index}`);
  assert.equal(getChoices(many, '', true).length, 25);
  assert.deepEqual([...getChoices(many, `${'x'.repeat(99)},`, true)], []);
});

test('bot names are cached, including failures, and rejections are cached longest', async () => {
  let now = 1;
  let requests = 0;
  let response = { body: '{"Result":{"a":{},"b":{}}}', status: 200 };
  type BotsModule = {
    clearBotNames: () => void;
    getBotNames: () => Promise<string[]>;
  };
  const { clearBotNames, getBotNames } = loadModule(
    'bots',
    {
      '../types/BotsResponse.js': { botsResponseSchema },
      './asf.js': { isRejected: (status: number) => status === 401 },
      './config.js': {
        configuration: () => 'unused',
        getASFURL: () => 'offline',
      },
      './logger.js': { logger: { error() {} } },
    },
    {
      AbortSignal,
      Date: { now: () => now },
      Error,
      fetch: () => {
        requests++;
        return Promise.resolve(
          new Response(response.body, { status: response.status }),
        );
      },
      Object,
    },
  ) as BotsModule;

  await Promise.all([getBotNames(), getBotNames()]);
  assert.deepEqual(await getBotNames(), ['a', 'b']);
  assert.equal(requests, 1);

  response = { body: '', status: 401 };
  now += 60_000;
  const rejected = await getBotNames();
  assert.equal(rejected.length, 0);
  now += 29 * 60_000;
  await getBotNames();
  assert.equal(requests, 2, 'A rejected password must not be retried early');

  response = { body: '', status: 500 };
  clearBotNames();
  await getBotNames();
  await getBotNames();
  assert.equal(requests, 3);
  now += 60_000;
  await getBotNames();
  assert.equal(requests, 4);
});

test('simple commands return every line of a multi-bot response', async () => {
  const replies: string[] = [];
  const requests: unknown[] = [];
  const response = '<a> 1\n<b> 2\n<c> 3';
  type FactoryModule = {
    createSimpleASFCommand: (name: string) => {
      execute: (interaction: unknown) => Promise<void>;
    };
  };
  const { createSimpleASFCommand } = loadModule('commandFactory', {
    './asf.js': {
      sendPrivilegedASFRequest: (
        _interaction: unknown,
        command: string,
        options: { args: string },
      ) => {
        requests.push([command, options.args]);
        return Promise.resolve(response);
      },
    },
    './printing.js': {
      longReplyToInteraction: (_interaction: unknown, message: string) => {
        replies.push(message);
        return Promise.resolve();
      },
    },
    './strings.js': { getDescription: (key: string) => key },
    'discord.js': { SlashCommandBuilder },
  }) as FactoryModule;
  await createSimpleASFCommand('2fa').execute({
    options: { getString: () => 'ASF' },
  });
  assert.deepEqual(requests, [['2fa', 'ASF']]);
  assert.deepEqual(replies, [response]);
});

test('oa only lists accounts the user may access', async () => {
  const replies: string[] = [];
  type OaModule = { execute: (interaction: unknown) => Promise<void> };
  const { execute } = loadModule('oa', {
    '../utils/asf.js': {
      checkASFPermissions: (user: string, account: string) =>
        user === 'user' && account === 'a',
      sendASFRequest: () =>
        Promise.resolve(
          [
            '<a> Owned already: app/10 | Game',
            '<b> Owned already: app/10 | Game',
            '<ASF> 2/2 bots already own game app/10 | Game.',
          ].join('\r\n'),
        ),
    },
    '../utils/printing.js': {
      longReplyToInteraction: (_interaction: unknown, message: string) => {
        replies.push(message);
        return Promise.resolve();
      },
    },
    '../utils/strings.js': { getDescription: (key: string) => key },
    'discord.js': { SlashCommandBuilder },
  }) as OaModule;
  await execute({
    options: { getString: () => 'Game' },
    user: { id: 'user' },
  });
  assert.deepEqual(replies, [
    '<a> Owned already: app/10 | Game\n<ASF> Found 1 matches.',
  ]);
});
