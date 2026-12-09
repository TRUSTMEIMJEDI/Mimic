<div align="center">

<img src="assets/mimic-logo.png" width="360" alt="Mimic logo">

# Mimic: local edition

**Control your League of Legends client from your phone, using only your own network.**<br>
Make lobbies, queue up, accept matches, pick and ban, and set runes, spells and skins from the couch: no account, no cloud, no app store.

[![Latest release](https://img.shields.io/github/v/release/TRUSTMEIMJEDI/Mimic?style=for-the-badge&color=c8aa6e&label=release)](https://github.com/TRUSTMEIMJEDI/Mimic/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/TRUSTMEIMJEDI/Mimic/total?style=for-the-badge&color=0ac8b9)](https://github.com/TRUSTMEIMJEDI/Mimic/releases)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-1e2328?style=for-the-badge&logo=windows)
![.NET 10](https://img.shields.io/badge/.NET-10-1e2328?style=for-the-badge&logo=dotnet)
![Vue 3](https://img.shields.io/badge/Vue-3-1e2328?style=for-the-badge&logo=vuedotjs)
[![License: MIT](https://img.shields.io/badge/license-MIT-1e2328?style=for-the-badge)](LICENSE)

### [⬇ Download Conduit.exe](https://github.com/TRUSTMEIMJEDI/Mimic/releases/latest)

</div>

```
 📱 Phone (browser)  ──── your Wi-Fi ────  🖥️ Conduit.exe on your PC  ──── same PC ────  ⚔️ League client
```

---

## Why Mimic: local edition?

[Mimic](https://github.com/molenzwiebel/Mimic) by molenzwiebel showed the League client's lobby and champion select as a web page on your phone. It's no longer maintained, and it connected your phone to your PC through Mimic's own servers on the internet (`rift.mimic.lol`, `app.mimic.lol`), which are gone.

This fork **removes the middleman.** Your PC serves the phone page itself, and your phone talks straight to your PC over your Wi-Fi. Nothing about your connection, your League client or what you do in it goes through a server on the internet. It's also been brought up to date with today's client: Quick Play, Arena, ARAM: Mayhem, Riot IDs, swaps and more.

## What you can do from your phone

- 🎮 **Lobbies**: create a lobby for any mode the client offers, pick your roles, invite online friends, and start or leave the queue.
- ⚡ **Quick Play**: set up both of your picks (champion, skin, runes and summoner spells) right from the lobby.
- 🏟️ **Arena and custom games**: Arena teams and Bravery, plus creating and managing custom games and switching teams.
- 🔔 **Ready check**: an alert on every queue pop, with sound, vibration and a countdown. Accept or decline with one tap.
- 🧙 **Champion select**: pick and ban with search, declare your champion, trade and swap positions or pick order, and use the bench and rerolls in ARAM.
- 📜 **Runes**: your rune pages as a list with icons, the client's suggested runes first, and a full rune editor.
- ✨ **Spells and skins**: choose summoner spells and skins before the game starts.
- 📲 **Feels like an app**: add it to your home screen, and it reconnects by itself when your phone wakes from sleep.

## Private by design

- 🏠 **Local only.** Conduit serves the page from your PC at `https://<your PC's IP>:8443/`. Mimic's servers and the original's Google Analytics aren't used at all.
- 🔐 **Encrypted twice.** On top of HTTPS, the phone and Conduit encrypt every message with a key only they know.
- ✅ **You approve every phone.** The first time a phone connects, Conduit asks you on your PC.
- 🔢 **Access code.** A 6-digit code, made and stored on your PC, keeps other pages and devices out. The QR code fills it in for you.
- 📦 **One file, no install.** A single self-contained `Conduit.exe` that lives in the tray.

## Getting started

1. Download **`Conduit.exe`** from the [latest release](https://github.com/TRUSTMEIMJEDI/Mimic/releases/latest) and run it on the PC that runs League. A Mimic icon appears in the system tray.
2. Click the tray icon to open **Connect a phone**.
3. Connect your phone to the same Wi-Fi as your PC and scan the QR code.
4. Your phone warns that the connection isn't private. Tap **Advanced → Proceed**. (Why? See below.)
5. Approve the phone on your PC when Conduit asks. Done!

> Windows may say *"Windows protected your PC"* because the app isn't code-signed. Click **More info → Run anyway**.

### Why the "not private" warning?

Your PC made its own HTTPS certificate, because no public certificate authority can vouch for a local address like `192.168.1.20`. The connection is still encrypted. Your browser may ask again from time to time (Chrome forgets the exception after about a week) and whenever your PC's IP address changes.

### Phone can't open the page?

- In Windows, set your Wi-Fi network to **Private** (*Settings → Network & internet → Wi-Fi → your network*).
- Allow Conduit through Windows Defender Firewall on private networks. Windows normally asks the first time Conduit runs.
- Some routers have *client isolation* (common on guest networks), which stops devices on the Wi-Fi from reaching each other. Use your main network.
- The tray menu shows whether League is connected, and **Debug** shows what Conduit is doing.

## What still uses the internet

- **The League client** talks to Riot as always.
- **Game images, game data and fonts on the phone page.** Champion, skin, spell, rune and profile icon images, plus champion and rune data, come from Riot's [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) and [CommunityDragon](https://www.communitydragon.org/). Fonts and icons come from Riot's and public CDNs. These are public files: those servers see your IP and which images you load, but nothing about your account or your client.

## Build from source

Requirements: the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) and [Node.js](https://nodejs.org) 22+.

```powershell
cd web
npm install
cd ../conduit
dotnet publish -c Release
```

This builds the phone page and embeds it in a single, self-contained `conduit\bin\Release\net10.0-windows\win-x64\publish\Conduit.exe` that runs on 64-bit Windows 10/11 without installing anything.

### How it works

| Part | What it does |
|---|---|
| [`web/`](web) | The phone page: Vue 3 and TypeScript, built with Vite |
| [`conduit/`](conduit) | The Windows tray app: C# (.NET 10, WPF) |
| `conduit/WebServer.cs` | Serves the embedded phone page over HTTPS on port 8443 with a self-signed certificate |
| `conduit/LocalRelay.cs` | The phone's WebSocket at `/mobile`, speaking the original Rift protocol so the page needed only a new address |
| `conduit/MobileConnectionHandler.cs` | Key exchange, encryption and relaying requests to the League client API |
| `conduit/LeagueConnection.cs` | Finds the League client, connects to it and listens to its events |
| `conduit/ConnectionManager.cs` | Follows League starting and stopping, and disconnects phones when it closes |

The original's internet relay server, Rift, is removed: Conduit does its job on your PC. It's still in the [original repository](https://github.com/molenzwiebel/Mimic/tree/master/rift).

## License

[MIT](LICENSE). Original work © Thijs Molendijk (molenzwiebel) and contributors.

Mimic is a fan-made tool and isn't endorsed by Riot Games. *League of Legends* is a trademark of Riot Games, Inc.
