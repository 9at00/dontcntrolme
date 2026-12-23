<div align="center">

# dontcntrolme

**A [Sunbird](https://github.com/sunbird-tools/sunbird) plugin that keeps you in control of your own voice state on Discord.**

![Version](https://img.shields.io/badge/version-1.3.0-5865F2)
![Platform](https://img.shields.io/badge/platform-desktop-111)
![Free to modify](https://img.shields.io/badge/free%20to-modify-2ea44f)

**English** · [العربية](README.ar.md)

</div>

---

## Features

| When someone… | The plugin… | You need |
|---|---|---|
| server mutes you | removes the mute | Mute Members |
| server deafens you | removes the deafen | Deafen Members |
| disconnects you | rejoins the same channel | access to the channel |
| moves you out of your pinned channel | takes you back | access to the channel |

It only reacts to what others do. Leaving, switching channels or moving the call to your phone yourself is left alone.

## Installation

1. Download [`dontcntrolme.js`](dontcntrolme.js).
2. Put it in Sunbird's plugins folder:
   ```
   %LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins
   ```
3. Restart Discord, turn the plugin on in Sunbird's settings, and join a voice channel.

Requires Sunbird `2026.12.21` or newer.

## Usage

**Pin a channel:** join a voice channel, right-click it and choose **Pin me here**. Choose **Unpin me** to stop. One channel can be pinned at a time, and it stays pinned after a restart.

**Settings:**

| Setting | Default | |
|---|---|---|
| Language | العربية | Language of messages and the right-click menu |
| Delay | 1 second | Wait before each action, from 0.5 to 2 seconds |
| Undo server mute | On | |
| Undo server deafen | On | |
| Rejoin | On | Applies to disconnects, not to pinning |

## Limits

- Discord's servers enforce permissions. Without Mute Members or Deafen Members, the plugin tells you once and stops trying until that mute or deafen is lifted.
- At most 5 mute or deafen removals, and 5 returns to a channel, every 30 seconds.
- If the channel is locked or full, you are told and stay disconnected.
- A pinned channel also brings you back from the server's AFK channel.

## Plugin permissions

| Permission | Why |
|---|---|
| `gateway` | See changes to your own voice state |
| `gateway-send` | Send you back to the right channel |
| `discord-write` | Remove the mute or deafen, and toggle your mute to rejoin |

No data is collected, and nothing is sent anywhere except Discord.

## Development

The tests run the plugin against a simulated Discord client and need only Node.js:

```
node test/sim.js
```

## Disclaimer

Client modifications are against Discord's Terms of Service, and using one can get your account banned. Moderators can still time you out, kick you or ban you. Use it at your own risk. This project is not affiliated with Discord or Sunbird.

## Authors

Made by **9at** and **Claude**. The idea of rejoining by toggling mute was inspired by Sunbird's `follow-user` plugin.

Anyone is free to use, change and share this plugin, with no conditions.
