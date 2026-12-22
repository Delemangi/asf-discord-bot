const strings: Record<string, string> = {
  appWithoutContext: 'The app and context must be given together.',
  asfNoResult: 'ASF returned no result.',
  asfRejected:
    'ASF rejected the password of the bot, or has temporarily blocked it.',
  asfTimeout: 'ASF did not respond in time.',
  asfUnreachable: 'ASF is unreachable.',
  cancel: 'Cancel',
  cancelled: 'Cancelled, nothing was sent to ASF.',
  confirm: 'Confirm',
  confirmed: 'Confirmed, waiting for ASF...',
  confirmTransfer:
    'This will transfer **all items** of every type that ASF is configured to transfer:',
  confirmUnpack: 'This will open **all booster packs** on these accounts:',
  emptyMessage: 'Received an empty message. Perhaps you should report it.',
  error:
    'An error occurred while executing the command. Perhaps you should report it.',
  invalidConfig:
    'The settings are invalid, so the previous ones are still used. Check the logs for details.',
  noBotPermission: 'You do not have permission to use that bot.',
  noCommandPermission: 'You do not have permission to use that command.',
  notAttempted: 'Not attempted, as the command took too long.',
  notAttemptedRejected: 'Not attempted, as ASF rejected the bot.',
  tooManyArguments: 'You have given too many arguments for the command.',
};

const descriptions: Record<string, string> = {
  '2fa': "Get bots' 2FA",
  '2fafinalize': "Finalize bots' 2FA",
  '2fainit': "Initialize bots' 2FA",
  '2fano': "Deny bots' confirmations",
  '2faok': "Confirm bots' confirmations",
  addlicense: 'Activate licenses on bots',
  asf: 'Call any ASF command',
  balance: "Get bots' wallet balance",
  farm: 'Restart idling on bots',
  inventory: "Get bots' inventory summary",
  level: "Get bots' level",
  load: 'Reload settings',
  nickname: "Change bot's nickname",
  oa: 'ASF: Get bots that own an app or sub',
  owns: 'Check if bots own games',
  pause: 'Pause idling on bots',
  permissions: "Get a user's permissions",
  play: 'Play games on bots',
  points: "Get bots' points in Steam store",
  privacy: "Set bots' privacy settings",
  redeem: 'Redeem CD keys on bots',
  reset: 'Stop playing games on bots',
  resume: 'Resume idling on bots',
  sa: 'Get status of all bots',
  start: 'Start bots',
  status: 'Get status of bots',
  stop: 'Stop bots',
  transfer: 'Transfer items between bots',
  unpack: 'Unpack booster packs on bots',
};

export const getString = (name: string) =>
  strings[name] ?? 'No string found. Perhaps you should report this error.';

export const getDescription = (name: string) =>
  descriptions[name] ??
  'No description found. Perhaps you should report this error.';
