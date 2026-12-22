import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

import { type Config, configSchema } from '../types/Config.js';

const partialConfigSchema = configSchema.partial();
type PartialConfig = Partial<Config>;
const ASFProtocolPattern = /^(?:https?|wss?):\/\//iu;
const secureProtocolPattern = /^(?:https|wss):\/\//iu;

const parseConfig = (data: unknown): PartialConfig => {
  const parsed = partialConfigSchema.parse(data);
  const result: PartialConfig = {};

  for (const key of Object.keys(parsed) as Array<keyof Config>) {
    if (parsed[key] !== undefined) {
      Object.assign(result, { [key]: parsed[key] });
    }
  }

  return result;
};

const defaultConfig: Config = {
  admins: [],
  applicationID: '',
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- ASF IPC commonly uses HTTP on trusted local or Docker networks by default.
  ASF: 'http://asf:1242',
  ASFLogChannels: [],
  ASFPassword: '',
  ASFPermissions: {},
  token: '',
};
const configState: { current: PartialConfig } = { current: {} };

export const configuration = <T extends keyof Config>(property: T): Config[T] =>
  configState.current[property] ?? defaultConfig[property];

export const getASFURL = (protocol: 'http' | 'ws', endpoint: string) => {
  const address = configuration('ASF');
  const scheme = secureProtocolPattern.test(address)
    ? `${protocol}s`
    : protocol;

  return `${scheme}://${address.replace(ASFProtocolPattern, '')}${endpoint}`;
};

const groupsSchema = z.record(z.string(), z.array(z.string()));

const expandGroups = (groups: z.infer<typeof groupsSchema>) => {
  const property = configState.current.ASFPermissions;

  if (property === undefined) {
    return;
  }

  for (const key of Object.keys(property)) {
    for (const [group, groupValues] of Object.entries(groups)) {
      if (!property[key]?.includes(`[${group}]`)) {
        continue;
      }

      property[key] = property[key].filter((value) => value !== `[${group}]`);
      property[key].push(...groupValues);
    }
  }
};

export const reloadConfig = async () => {
  const groups = groupsSchema.parse(
    JSON.parse(await readFile('./config/groups.json', 'utf8')),
  );
  configState.current = parseConfig(
    JSON.parse(await readFile('./config/config.json', 'utf8')),
  );
  expandGroups(groups);
};

export const loadConfig = () => {
  configState.current = parseConfig(
    JSON.parse(readFileSync('./config/config.json', 'utf8')),
  );
  const groups = groupsSchema.parse(
    JSON.parse(readFileSync('./config/groups.json', 'utf8')),
  );
  expandGroups(groups);
};

if (Object.keys(configState.current).length === 0) {
  loadConfig();
}
