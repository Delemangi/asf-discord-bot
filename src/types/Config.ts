import { z } from 'zod';

export const ASFProtocolPattern = /^(?:https?|wss?):\/\//iu;

// Only a host, port and path can be used, so logins, queries, fragments and
// other protocols are not allowed.
const addressPattern = /^(?!.*:\/)[^#/?@][^#?@]*$/u;

const isValidAddress = (value: string) => {
  const address = value.replace(ASFProtocolPattern, '');

  return addressPattern.test(address) && URL.canParse(`https://${address}/api`);
};

export const configSchema = z.object({
  admins: z.array(z.string()),
  applicationID: z.string(),
  ASF: z.string().refine(isValidAddress, 'Invalid ASF address'),
  ASFLogChannels: z.array(z.string()),
  ASFPassword: z.string(),
  ASFPermissions: z.record(z.string(), z.array(z.string())),
  token: z.string(),
});

export type Config = z.infer<typeof configSchema>;
