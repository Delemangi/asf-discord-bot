import { botsResponseSchema } from '../types/BotsResponse.js';
import { isRejected } from './asf.js';
import { configuration, getASFURL } from './config.js';
import { logger } from './logger.js';

const botsEndpoint = '/api/bot/ASF';

// Discord expects autocomplete responses within three seconds.
const requestTimeout = 2_000;
const cacheDuration = 60_000;

// Autocomplete runs while typing, so rejected attempts would quickly make ASF
// block the bot.
const rejectedCacheDuration = 30 * 60_000;

const cache: { expiresAt: number; names: Promise<string[]> | undefined } = {
  expiresAt: 0,
  names: undefined,
};

const fetchBotNames = async () => {
  try {
    const result = await fetch(getASFURL('http', botsEndpoint), {
      headers: { Authentication: configuration('ASFPassword') },
      signal: AbortSignal.timeout(requestTimeout),
    });

    if (!result.ok) {
      if (isRejected(result.status)) {
        cache.expiresAt = Date.now() + rejectedCacheDuration;
      }

      logger.error(`Failed to get the ASF bots: ${result.status}`);
      return [];
    }

    const { Result: bots } = botsResponseSchema.parse(await result.json());
    return Object.keys(bots);
  } catch (error) {
    // The error message is not logged, as it can contain the ASF password.
    logger.error(
      `Failed to get the ASF bots: ${error instanceof Error ? error.name : 'unknown error'}`,
    );
    return [];
  }
};

// Failures are cached as well, so that typing does not cause a request each time.
export const getBotNames = () => {
  if (cache.names === undefined || Date.now() >= cache.expiresAt) {
    cache.expiresAt = Date.now() + cacheDuration;
    cache.names = fetchBotNames();
  }

  return cache.names;
};

export const clearBotNames = () => {
  cache.names = undefined;
};
