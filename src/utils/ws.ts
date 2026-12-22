import { setTimeout as setTimeoutPromise } from 'node:timers/promises';
import { inspect } from 'node:util';
import { WebSocket } from 'ws';

import { asfResponseSchema } from '../types/AsfResponse.js';
import { configuration, getASFURL } from './config.js';
import { logger } from './logger.js';
import { printLog } from './printing.js';

const endpoint = '/api/nlog';
const buffer: string[] = [];

type Connection = { password: string; url: string; ws: WebSocket };

const state: {
  connection?: Connection;
  reconnectTimer?: ReturnType<typeof setTimeout>;
} = {};

export const initializeWS = () => {
  const password = configuration('ASFPassword');
  const url = getASFURL('ws', endpoint);
  const ws = new WebSocket(url, {
    headers: {
      Authentication: password,
      'Content-Type': 'application/json',
    },
  });
  const previous = state.connection?.ws;

  clearTimeout(state.reconnectTimer);
  state.connection = { password, url, ws };

  ws.on('message', (data: Buffer) => {
    try {
      const json = asfResponseSchema.parse(JSON.parse(data.toString('utf8')));
      buffer.push(json.Result);
    } catch (error) {
      logger.error(`Received an invalid WS message\n${error}`);
    }
  });
  ws.on('error', (error) => {
    if (state.connection?.ws === ws) {
      logger.error(`Encountered WS error\n${inspect(error)}`);
    }
  });
  ws.on('close', (code) => {
    // A replaced connection must not trigger another reconnect.
    if (state.connection?.ws !== ws) {
      return;
    }

    logger.error(`The WS connection was closed\n${code}`);

    state.reconnectTimer = setTimeout(initializeWS, 10_000);
  });

  previous?.terminate();
};

export const refreshWS = () => {
  const { connection } = state;

  if (
    connection !== undefined &&
    (connection.password !== configuration('ASFPassword') ||
      connection.url !== getASFURL('ws', endpoint))
  ) {
    initializeWS();
  }
};

const sendASFLogBatch = async () => {
  const logs = buffer.join('\n');
  buffer.length = 0;

  if (logs.length === 0) {
    return;
  }
  await Array.fromAsync(configuration('ASFLogChannels'), async (channel) => {
    try {
      await printLog(channel, logs);
    } catch (error) {
      logger.error(`Failed to print ASF log to channel ${channel}\n${error}`);
    }
    return true;
  });
};

export const sendASFLogs = () =>
  new Promise<void>((_resolve, reject) => {
    const sendNextBatch = async () => {
      try {
        await sendASFLogBatch();
        await setTimeoutPromise(5_000);
        // Do not retain an ever-growing chain of promises for this infinite pump.
        void sendNextBatch();
      } catch (error) {
        reject(
          error instanceof Error
            ? error
            : new Error(String(error), { cause: error }),
        );
      }
    };

    void sendNextBatch();
  });
