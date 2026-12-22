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

// Discord accepts replies for 15 minutes. Stop starting requests early enough
// for the last one to time out and the collected output to be sent.
const batchTimeout = 12 * 60_000;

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

class ASFRejectedError extends ASFRequestError {
  override name = 'ASFRejectedError';
}

export const getErrorMessage = (error: unknown) =>
  error instanceof ASFRequestError ? error.message : getString('error');

const formatAccountMessage = (account: string, message: string) =>
  account === '' ? message : `<${account}> ${message}`;

export const isRejected = (status: number) => status === 401 || status === 403;

const getFailureString = (errorName: string) => {
  switch (errorName) {
    case 'SyntaxError':
      return getString('error');

    case 'TimeoutError':
      return getString('asfTimeout');

    default:
      return getString('asfUnreachable');
  }
};

const readBody = async (result: Response): Promise<unknown> => {
  try {
    return await result.json();
  } catch (error) {
    // Error responses are not guaranteed to have a JSON body.
    if (result.ok) {
      throw error;
    }

    return undefined;
  }
};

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
  let body: unknown;

  try {
    result = await fetch(getASFURL('http', commandEndpoint), settings);
    body = await readBody(result);
  } catch (error) {
    const { cause, name } =
      error instanceof Error ? error : new Error(String(error));
    const message = getFailureString(name);

    // The error message is not logged, as it can contain the ASF password.
    logger.error(
      `${description} failed: ${message} ${cause === undefined ? name : inspect(cause)}`,
    );
    throw new ASFRequestError(message, { cause: error });
  }

  if (!result.ok) {
    logger.error(
      `${description} failed: ${result.status} ${result.statusText}`,
    );

    if (isRejected(result.status)) {
      throw new ASFRejectedError(getString('asfRejected'));
    }

    const message = asfResponseSchema.safeParse(body).data?.Message ?? '';

    throw new ASFRequestError(message === '' ? getString('error') : message);
  }

  return asfResponseSchema.parse(body).Result ?? '';
};

type AccountRequestOptions = {
  account: string;
  batch: Batch;
  extraArgs: string[];
  target: string | undefined;
};

type Batch = { deadline: number; isRejected: boolean };

const sendAccountRequest = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  { account, batch, extraArgs, target }: AccountRequestOptions,
) => {
  // Every further attempt would bring the bot closer to being blocked by ASF.
  if (batch.isRejected) {
    return formatAccountMessage(account, getString('notAttemptedRejected'));
  }

  if (Date.now() >= batch.deadline) {
    return formatAccountMessage(account, getString('notAttempted'));
  }

  const resolved = resolveAccount(interaction.user.id, account);

  if (resolved === undefined) {
    return formatAccountMessage(account, getString('noBotPermission'));
  }

  const requestArgs = [resolved, ...extraArgs];

  if (target !== undefined) {
    // Checked for every request, as permissions can be reloaded mid-batch.
    const resolvedTarget = resolveAccount(interaction.user.id, target);

    if (resolvedTarget === undefined) {
      return formatAccountMessage(target, getString('noBotPermission'));
    }

    requestArgs.push(resolvedTarget);
  }

  try {
    const result = await sendASFRequest(
      interaction,
      command,
      requestArgs.join(' ').trim(),
    );

    return result === ''
      ? formatAccountMessage(resolved, getString('asfNoResult'))
      : result;
  } catch (error) {
    if (error instanceof ASFRejectedError) {
      batch.isRejected = true;
    }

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
  target?: string;
};

export const sendPrivilegedASFRequest = async (
  interaction: ChatInputCommandInteraction,
  command: string,
  { args, numberExtraArgs = 0, target }: PrivilegedRequestOptions,
) => {
  const [accounts, ...extraArgs] = args.split(' ');

  // this shouldn't ever happen
  if (accounts === undefined) {
    return getString('error');
  }

  if (numberExtraArgs < extraArgs.length) {
    return getString('tooManyArguments');
  }

  const batch: Batch = {
    deadline: Date.now() + batchTimeout,
    isRejected: false,
  };
  const output: string[] = [];

  await Array.fromAsync(accounts.split(','), async (account) => {
    if (accounts !== '' && account === '') {
      return '';
    }

    const message = await sendAccountRequest(interaction, command, {
      account,
      batch,
      extraArgs,
      target,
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
) => {
  if (!checkASFPermissions(interaction.user.id)) {
    return getString('noCommandPermission');
  }

  const result = await sendASFRequest(interaction, command, args.join(' '));

  return result === '' ? getString('asfNoResult') : result;
};

export const permissionsCommand = (user: User) => {
  const permissions = configuration('ASFPermissions')[user.id];

  if (permissions === undefined || permissions.length === 0) {
    return `<${user.tag}> Permissions: -`;
  }

  return permissions.includes(all)
    ? `<${user.tag}> Permissions: All`
    : `<${user.tag}> Permissions: ${permissions.join(', ')}`;
};
