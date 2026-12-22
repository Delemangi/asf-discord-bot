# ArchiSteamFarm Discord Bot

Discord bot for [ArchiSteamFarm](https://github.com/JustArchiNET/ArchiSteamFarm), powered by [discord.js](https://github.com/discordjs/discord.js) 14. Requires Node.js 22 or later.

This bot is intended to be ran alongside ArchiSteamFarm, and will allow the user to manage ASF from Discord.

It's recommended, but not required to run this inside a Docker container.

## Installation

### Installation (Docker)

1. Clone the repository: `git@github.com:Delemangi/asf-discord-bot.git`
2. Build the images: `docker compose build`

### Installation (Normal)

1. Clone the repository: `git@github.com:Delemangi/asf-discord-bot.git`
2. Install the dependencies: `npm i`
3. Build the bot: `npm run build`

## Running

### Running (Docker)

`docker compose up`

The bot runs as the unprivileged `node` user (UID 1000). On Linux, make sure that user can read `config`, and create a `logs` folder it can write to before the first start: `mkdir -p logs && sudo chown -R 1000:1000 logs`.

ASF's port 1242 is only published on `127.0.0.1`. Change the port mapping in the compose file if you need to reach it from other machines.

### Running (Normal)

`npm run start`

### Note

The bot registers its application commands when it starts, if they have changed. You can also do it manually with `npm run command:register`. Conversely, `npm run command:unregister` removes all commands until the next start.

## Commands

| Command | Description |
| --- | --- |
| `/2fa` | Get bots' 2FA |
| `/2fafinalize` | Finalize bots' 2FA |
| `/2fainit` | Initialize bots' 2FA |
| `/2fano` | Deny bots' confirmations |
| `/2faok` | Confirm bots' confirmations |
| `/addlicense` | Activate licenses on bots |
| `/asf` | Call any ASF command |
| `/balance` | Get bots' wallet balance |
| `/farm` | Restart idling on bots |
| `/inventory` | Get bots' inventory summary |
| `/level` | Get bots' level |
| `/load` | Reload settings |
| `/nickname` | Change bot's nickname |
| `/oa` | Get bots that own an app or sub |
| `/owns` | Check if bots own games |
| `/pause` | Pause idling on bots |
| `/permissions` | Get a user's permissions |
| `/play` | Play games on bots |
| `/points` | Get bots' points in Steam store |
| `/privacy` | Set bots' privacy settings |
| `/redeem` | Redeem CD keys on bots |
| `/reset` | Stop playing games on bots |
| `/resume` | Resume idling on bots |
| `/sa` | Get status of all bots |
| `/start` | Start bots |
| `/status` | Get status of bots |
| `/stop` | Stop bots |
| `/transfer` | Transfer items between bots |
| `/unpack` | Unpack booster packs on bots |

## Configuration

Create a `config` folder with:

1. `config.json` for the basic configuration of the Discord bot and ASF
2. `groups.json` for the groups of accounts on ASF

### `config.json`

Example for `config.json`:

```json
{
  "ASF": "",
  "ASFLogChannels": [],
  "ASFPassword": "",
  "ASFPermissions": {},
  "admins": [],
  "applicationID": "",
  "token": ""
}
```

The minimum required config properties for `config.json` are:

- `token` (the Discord bot's token)
- `applicationID` (the Discord bot's application ID, for registering the application commands)
- `ASF` (where ASF is located, in case of Docker setup, this should probably be `asf:1242`)

It's also highly recommended to set a password for ASF, especially if you are running it outside a Docker container.

The `ASFLogChannels` property should be a list of IDs of channels where the bot should send the ASF log. Leave it empty to not connect to the ASF log at all.

The `ASFPermissions` property should be an object whose keys are user IDs and values are lists of accounts or groups of accounts. See `groups.json` for more information.

The `admins` property is a list of IDs of users who will be able to execute important commands.

### `groups.json`

Example for `groups.json`:

```json
{
  "csgo": [
    "account1",
    "account2",
    "account3"
  ],
  "rust": [
    "account4",
    "account5",
    "account6"
  ]
}
```

With above example configuration for `groups.json`, these groups can be used instead of listing all accounts in `config.json`. For example:

```json
{
  ...
  "ASFPermissions": {
    "user_id": [
      "account7",
      "account8",
      "[csgo]"
    ]
  }
}
```

In this example, the user would have access to the accounts `account7`, `account8`, and all accounts under the group `csgo`.

## Communication with ASF

Please note that you may have to create an IPC config to be able to access ASF. Example `IPC.config`:

```json
{
    "Kestrel":
    {
        "Endpoints":
        {
            "http":
            {
                "Url": "http://*:1242"
            }
        }
    },
    "PathBase": "/"
}
```

In addition, make sure that the password in the ASF config and in the bot config are matching.
