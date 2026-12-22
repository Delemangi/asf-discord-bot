import { type ChatInputCommandInteraction, type User } from 'discord.js';
import { inspect } from 'node:util';

import { asfResponseSchema } from '../types/AsfResponse.js';
import { configuration, getASFURL } from './config.js';
import { logger } from './logger.js';
import { getString } from './strings.js';

const all = '[all]';

const commandEndpoint = '/api/command';

// ASF cancels the running command when the request is aborted, so leave enough
// time for slow ones such as redeeming many keys.
const requestTimeout = 120_000;

export const checkASFPermissions = (user: string, account = '') => {
  const permissions = configuration('ASFPermissions');
  const userPermissions = permissions[user] ?? [];

  return userPermissions.includes(account) || userPermissions.includes(all);
};

// Exact matches win. Otherwise the configured spelling is returned, so ASF only
// ever receives account names that were explicitly granted.
export const resolveAccount = (user: string, account: string) =>
  checkASFPermissions(user, account)
    ? account
    : configuration('ASFPermissions')[user]?.find(
        (permission) => permission.toLowerCase() === account.toLowerCase(),
      );

class ASFRequestError extends Error {
  override name = 'ASFRequestError';
}

export const getErrorMessage = (error: unknown) =>
  error instanceof ASFRequestError ? error.message : getString('error');

const formatAccountMessage = (account: string, message: string) =>
  account === '' ? message : `<${account}> ${message}`;

export const sendASFRequest = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  args: string,
) => {
  // Arguments may contain CD keys or activation codes, so they are never logged.
  const description = `The ASF request ${command} from interaction ${interaction.id}`;
  const settings = {
    body: JSON.stringify({ Command: `${command} ${args}` }),
    headers: {
      Authentication: configuration('ASFPassword'),
      'Content-Type': 'application/json',
    },
    method: 'POST',
    signal: AbortSignal.timeout(requestTimeout),
  };
  let result: Response;

  try {
    result = await fetch(getASFURL('http', commandEndpoint), settings);
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const message = getString(isTimeout ? 'asfTimeout' : 'asfUnreachable');

    logger.error(
      `${description} failed: ${message} ${error instanceof Error ? inspect(error.cause) : ''}`,
    );
    throw new ASFRequestError(message, { cause: error });
  }

  if (!result.ok) {
    logger.error(
      `${description} failed: ${result.status} ${result.statusText}`,
    );

    throw new ASFRequestError(getString('error'));
  }

  const json = asfResponseSchema.parse(await result.json());
  return json.Result;
};

const sendAccountRequest = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  { account, extraArgs }: { account: string; extraArgs: string[] },
) => {
  const resolved = resolveAccount(interaction.user.id, account);

  if (resolved === undefined) {
    return formatAccountMessage(account, getString('noBotPermission'));
  }

  try {
    return await sendASFRequest(
      interaction,
      command,
      `${resolved} ${extraArgs.join(' ')}`.trim(),
    );
  } catch (error) {
    if (!(error instanceof ASFRequestError)) {
      logger.error(
        `The ASF request ${command} from interaction ${interaction.id} failed: ${error}`,
      );
    }

    return formatAccountMessage(resolved, getErrorMessage(error));
  }
};

type PrivilegedRequestOptions = {
  args: string;
  numberExtraArgs?: number;
};

export const sendPrivilegedASFRequest = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  { args, numberExtraArgs = 0 }: PrivilegedRequestOptions,
) => {
  const [accounts, ...extraArgs] = args.split(' ');

  // this shouldn't ever happen
  if (accounts === undefined) {
    return getString('error');
  }

  if (numberExtraArgs < extraArgs.length) {
    return getString('tooManyArguments');
  }

  const output: string[] = [];

  await Array.fromAsync(accounts.split(','), async (account) => {
    if (accounts !== '' && account === '') {
      return '';
    }

    const message = await sendAccountRequest(interaction, command, {
      account,
      extraArgs,
    });

    output.push(message);
    return message;
  });

  return output.join('\n');
};

export const executeASFCommand = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  args: string[],
) =>
  checkASFPermissions(interaction.user.id)
    ? sendASFRequest(interaction, command, args.join(' '))
    : getString('noCommandPermission');

export const permissionsCommand = (user: User) => {
  const permissions = configuration('ASFPermissions')[user.id];

  if (permissions === undefined || permissions.length === 0) {
    return `<${user.tag}> Permissions: -`;
  }

  return permissions.includes(all)
    ? `<${user.tag}> Permissions: All`
    : `<${user.tag}> Permissions: ${permissions.join(', ')}`;
};
