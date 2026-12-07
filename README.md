![Mimic Logo](assets/mimic-logo.png?raw=true)

# :satellite: Mimic: local edition

Control your League of Legends client from your phone, using only your own network.

This is a fork of [Mimic](https://github.com/molenzwiebel/Mimic) by molenzwiebel, which is no longer maintained. Mimic shows the League client's lobby and champion select as a web page on your phone, so you can create lobbies, queue up, accept matches, pick and ban champions, and set runes and summoner spells away from your desk.

The original Mimic connected your phone to your PC through Mimic's servers on the internet (`rift.mimic.lol`), and loaded the phone page from `app.mimic.lol`. **This fork removes both:** your PC serves the phone page itself, and your phone connects straight to your PC over your Wi-Fi. Nothing about your connection, your League client or what you do in it goes through a server on the internet.

## How it works

```
 Phone (browser)  ──── your Wi-Fi ────  Conduit.exe on your PC  ──── same PC ────  League client
```

- **Conduit** runs in the Windows tray. While League is running, it serves the phone page at `https://<your PC's IP>:8443/` and relays the phone's requests to the League client.
- The phone and Conduit **encrypt everything** they send each other, on top of HTTPS. The first time a phone connects, Conduit asks you to approve it on your PC.
- A 6-digit **access code**, made on your PC, keeps other pages and devices out. The QR code fills it in for you.

## Download

Download `Conduit.exe` from the [latest release](https://github.com/TRUSTMEIMJEDI/Mimic/releases/latest) (currently [3.1.0](https://github.com/TRUSTMEIMJEDI/Mimic/releases/tag/v3.1.0)). It is a single file for 64-bit Windows 10/11 and needs no install.

## Getting started

1. Run `Conduit.exe` on the PC that runs League. A Mimic icon appears in the system tray.
2. Click the tray icon to open **Connect a phone**.
3. Connect your phone to the same Wi-Fi as your PC and scan the QR code.
4. Your phone warns that the connection is not private. This is expected: your PC made its own certificate, because no public certificate authority can vouch for a local address. Tap **Advanced**, then **Proceed**. Your browser may ask again from time to time (Chrome forgets the exception after about a week), and whenever your PC's IP address changes.
5. Approve the phone on your PC when Conduit asks.

If your phone cannot open the page:

- In Windows, set your Wi-Fi network to **Private** (Settings → Network & internet → Wi-Fi → your network).
- Allow Conduit through Windows Defender Firewall on private networks. Windows normally asks the first time Conduit runs.
- Some routers have "client isolation" (common on guest networks), which stops devices on the Wi-Fi from reaching each other. Use your main network.

## What still uses the internet

- **The League client** talks to Riot as always.
- **Game images, game data and fonts on the phone page.** Champion, skin, summoner spell, rune and profile icon images, plus champion and rune data, are downloaded by your phone from Riot's [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) and [CommunityDragon](https://www.communitydragon.org/). Fonts and icons come from Riot's and public CDNs. These are public files: the requests show those servers your IP address and which images you load, but nothing about your account or your client.

Mimic's own servers (`rift.mimic.lol`, `app.mimic.lol`) and the original's Google Analytics are not used at all.

## Building

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) and [Node.js](https://nodejs.org) 22 or newer.

```
cd web
npm install
cd ../conduit
dotnet publish -c Release
```

This builds the phone page and embeds it in a single, self-contained `conduit/bin/Release/net10.0-windows/win-x64/publish/Conduit.exe` that runs on 64-bit Windows 10/11 without installing anything.

## Components

- [**Web**](/web): the phone page. Vue 3 and TypeScript.
- [**Conduit**](/conduit): the Windows tray app. C# (.NET 10, WPF). Serves the phone page, relays its requests to the League client, and watches for League starting and stopping.

The original's internet relay server, Rift, is removed: Conduit does its job on your PC. It is still in the [original repository](https://github.com/molenzwiebel/Mimic/tree/master/rift).

## License

Mimic and all of its components are released under the [MIT](LICENSE) license. Original work © Thijs Molendijk (molenzwiebel) and contributors.
